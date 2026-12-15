import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { AddressInfo } from 'net';

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn() },
}));

jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { generateToken } from '../src/api/middleware/auth';
import providerRegistry from '../src/providers/registry';
import { PiperTTSProvider, wavDurationSec } from '../src/providers/piper/PiperTTSProvider';
import { SpeechProviderPool } from '../src/providers/SpeechProviderPool';
import { PIPER_VOICES, allowedPiperVoices, findPiperVoice } from '../src/providers/piper/voices';
import { detectSpeechLanguage, normalizeSpeechLanguage } from '../src/providers/piper/language';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'piper-test-'));
const voicesDir = path.join(tmp, 'voices');
const argsLog = path.join(tmp, 'args.log');

/** Fake `piper`: answers --version, logs its args and writes a 1 s silent WAV to stdout. */
const fakePiper = path.join(tmp, 'fake-piper.js');
fs.writeFileSync(fakePiper, `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('1.9.0'); process.exit(0); }
let text = '';
process.stdin.on('data', (c) => { text += c; });
process.stdin.on('end', () => {
  fs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify({ args, text }));
  if (text.includes('FAIL')) { process.stderr.write('boom'); process.exit(3); }
  const rate = 22050, data = Buffer.alloc(rate * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  process.stdout.write(Buffer.concat([h, data]));
});
`, { mode: 0o755 });

/** Seed the cache with a sparse file of the right size so no download happens. */
function seedVoice(id: string): void {
  const voice = findPiperVoice(id)!;
  fs.mkdirSync(voicesDir, { recursive: true });
  const fd = fs.openSync(path.join(voicesDir, `${voice.id}.onnx`), 'w');
  fs.ftruncateSync(fd, voice.onnxBytes);
  fs.closeSync(fd);
  fs.writeFileSync(path.join(voicesDir, `${voice.id}.onnx.json`), '{}');
}

const PERSIAN = 'سلام، به استودیوی هوش مصنوعی سینا خوش آمدید.';

describe('Persian language detection', () => {
  it('detects Persian script and honours explicit hints', () => {
    expect(detectSpeechLanguage(PERSIAN)).toBe('fa');
    expect(detectSpeechLanguage('Hello world')).toBe('en');
    expect(detectSpeechLanguage('Hello', 'fa-IR')).toBe('fa');
    expect(normalizeSpeechLanguage('Persian')).toBe('fa');
    expect(normalizeSpeechLanguage('auto')).toBeUndefined();
  });
});

describe('Piper voice licensing', () => {
  it('enables only commercially cleared voices by default and never blocked ones', () => {
    expect(allowedPiperVoices({}).map((v) => v.id)).toEqual(['fa_IR-amir-medium']);
    const all = allowedPiperVoices({ PIPER_ALLOW_NONCOMMERCIAL_VOICES: 'true' }).map((v) => v.id);
    expect(all).toContain('fa_IR-ganji-medium');
    expect(all).not.toContain('fa_IR-magnoliasis-medium');
    expect(all).not.toContain('fa_IR-gyro-medium');
    expect(allowedPiperVoices({ PIPER_ALLOWED_VOICES: 'magnoliasis' })).toEqual([]);
    expect(PIPER_VOICES.every((v) => /^[0-9a-f]{64}$/.test(v.onnxSha256) && /^[0-9a-f]{64}$/.test(v.configSha256))).toBe(true);
  });
});

describe('PiperTTSProvider (fake binary)', () => {
  const provider = new PiperTTSProvider({ bin: fakePiper, voicesDir, env: {} });

  beforeAll(() => seedVoice('fa_IR-amir-medium'));

  it('initializes, synthesizes Persian as WAV via stdin and passes speed as length scale', async () => {
    await provider.initialize();
    const result = await provider.synthesize({ text: `${PERSIAN}\nخط دوم`, speed: 2 });
    expect(result.audio.toString('ascii', 0, 4)).toBe('RIFF');
    expect(result.mimeType).toBe('audio/wav');
    expect(result.voice).toBe('fa_IR-amir-medium');
    expect(result.durationSec).toBeCloseTo(1, 2);
    const logged = JSON.parse(fs.readFileSync(argsLog, 'utf8'));
    expect(logged.text).toBe(`${PERSIAN} خط دوم`);
    expect(logged.args).toEqual(expect.arrayContaining(['-f', '-', '--length-scale', '0.5']));
  });

  it('rejects non-Persian text, over-long text, and voices that are not license-cleared', async () => {
    expect((await provider.validateInput('text_to_speech', { text: 'hello there' })).valid).toBe(false);
    expect((await provider.validateInput('text_to_speech', { text: 'س'.repeat(1001) })).valid).toBe(false);
    await expect(provider.synthesize({ text: PERSIAN, voice: 'ganji' })).rejects.toMatchObject({ code: 'TTS_VOICE_NOT_ALLOWED' });
    await expect(provider.synthesize({ text: PERSIAN, voice: 'magnoliasis' })).rejects.toMatchObject({ code: 'TTS_VOICE_NOT_ALLOWED' });
  });

  it('surfaces a failing piper process as a retryable error', async () => {
    await expect(provider.synthesize({ text: `${PERSIAN} FAIL` })).rejects.toMatchObject({ code: 'TTS_SYNTHESIS_FAILED' });
  });

  it('runs one synthesis at a time', async () => {
    const results = await Promise.all([1, 2, 3].map(() => provider.synthesize({ text: PERSIAN })));
    expect(results).toHaveLength(3);
  });

  it('lists the catalog with license and enabled state', () => {
    const voices = provider.listVoices();
    expect(voices).toHaveLength(PIPER_VOICES.length);
    expect(voices.find((v) => v.id === 'fa_IR-amir-medium')).toMatchObject({ enabled: true, default: true, downloaded: true });
    expect(voices.find((v) => v.id === 'fa_IR-magnoliasis-medium')).toMatchObject({ enabled: false });
  });

  it('is unavailable when the binary is missing', async () => {
    const missing = new PiperTTSProvider({ bin: path.join(tmp, 'nope'), voicesDir, env: {} });
    expect(await missing.healthCheck()).toBe(false);
    await expect(missing.initialize()).rejects.toMatchObject({ code: 'TTS_BINARY_MISSING' });
  });

  it('rejects a downloaded voice whose checksum does not match', async () => {
    const server = http.createServer((_req, res) => res.end('not a real model'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    try {
      const downloader = new PiperTTSProvider({
        bin: fakePiper, voicesDir: path.join(tmp, 'dl'), baseUrl: `http://127.0.0.1:${port}`, env: {},
      });
      await expect(downloader.ensureVoice(findPiperVoice('amir')!)).rejects.toMatchObject({ code: 'TTS_VOICE_CHECKSUM' });
      expect(fs.readdirSync(path.join(tmp, 'dl')).filter((f) => f.endsWith('.onnx'))).toEqual([]);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('wavDurationSec ignores non-WAV input', () => {
    expect(wavDurationSec(Buffer.from('nope'))).toBe(0);
  });
});

describe('SpeechProviderPool routing', () => {
  it('routes Persian to Piper and English to an opted-in English provider', async () => {
    const piper = new PiperTTSProvider({ bin: fakePiper, voicesDir, env: {} });
    const english: any = {
      name: 'cloudflare-workers-ai', capabilities: ['text_to_speech'],
      validateInput: jest.fn(async (_t: string, input: any) => ({ valid: input.language === 'en' })),
      synthesizeSpeech: jest.fn(async () => ({ id: 'e', url: 'data:audio/mpeg;base64,AAAA', format: 'audio/mpeg', size: 3, metadata: { provider: 'cloudflare-workers-ai' } })),
      healthCheck: async () => true,
    };
    const pool = new SpeechProviderPool([english, piper]);
    const fa = await pool.synthesizeSpeech({ text: PERSIAN });
    expect(fa.metadata).toMatchObject({ provider: 'piper', language: 'fa', pool: 'speech-pool' });
    const en = await pool.synthesizeSpeech({ text: 'Hello from SINA' });
    expect(en.metadata).toMatchObject({ provider: 'cloudflare-workers-ai', language: 'en' });
    await expect(new SpeechProviderPool([piper]).synthesizeSpeech({ text: 'Hello' }))
      .rejects.toMatchObject({ code: 'TTS_LANGUAGE_UNSUPPORTED' });
  });
});

describe('TTS API', () => {
  const app = createApp();
  const token = generateToken('tts-user', 'tts@example.com', 'user');

  beforeAll(() => {
    seedVoice('fa_IR-amir-medium');
    providerRegistry.register(new PiperTTSProvider({ bin: fakePiper, voicesDir, env: {} }));
  });

  it('lists voices publicly with license classes', async () => {
    const res = await request(app).get('/api/v1/tts/voices');
    expect(res.status).toBe(200);
    expect(res.body.data.piperAvailable).toBe(true);
    const amir = res.body.data.voices.find((v: any) => v.id === 'fa_IR-amir-medium');
    expect(amir).toMatchObject({ enabled: true, license: { class: 'commercial' } });
  });

  it('requires auth to synthesize', async () => {
    const res = await request(app).post('/api/v1/tts/synthesize').send({ text: PERSIAN });
    expect(res.status).toBe(401);
  });

  it('returns WAV bytes for Persian text', async () => {
    const res = await request(app)
      .post('/api/v1/tts/synthesize')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: PERSIAN, format: 'wav' })
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (c: Buffer) => chunks.push(c));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('audio/wav');
    expect(res.headers['x-tts-provider']).toBe('piper');
    expect((res.body as Buffer).toString('ascii', 0, 4)).toBe('RIFF');
  });

  it('returns JSON with a data URL on request and validates input', async () => {
    const json = await request(app)
      .post('/api/v1/tts/synthesize?response=json')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: PERSIAN });
    expect(json.status).toBe(200);
    expect(json.body.data.url).toMatch(/^data:audio\/wav;base64,/);
    const bad = await request(app).post('/api/v1/tts/synthesize').set('Authorization', `Bearer ${token}`).send({ text: '' });
    expect(bad.status).toBe(400);
  });
});
