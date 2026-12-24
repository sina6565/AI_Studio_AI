/**
 * Remote Persian TTS: the SnapDeploy engine container (deploy/snapdeploy/engine-server.js)
 * and PiperTTSProvider's remote mode (PIPER_REMOTE_URL + shared secret).
 * Uses a fake `piper` so no binary, voice download or network is needed.
 */
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { AddressInfo } from 'net';
import { PiperTTSProvider, piperRemoteConfig } from '../src/providers/piper/PiperTTSProvider';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'piper-remote-'));
const voicesDir = path.join(tmp, 'voices');
const argsLog = path.join(tmp, 'args.log');
const SECRET = 'test-engine-secret-0123456789abcdef';
const PERSIAN = 'سلام، به استودیوی هوش مصنوعی سینا خوش آمدید.';

const fakePiper = path.join(tmp, 'fake-piper.js');
fs.writeFileSync(fakePiper, `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('1.9.0'); process.exit(0); }
let text = '';
process.stdin.on('data', (c) => { text += c; });
process.stdin.on('end', () => {
  fs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify({ args, text }));
  const rate = 22050, data = Buffer.alloc(rate * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  process.stdout.write(Buffer.concat([h, data]));
});
`, { mode: 0o755 });
fs.mkdirSync(voicesDir, { recursive: true });
fs.writeFileSync(path.join(voicesDir, 'fa_IR-amir-medium.onnx'), 'x');
fs.writeFileSync(path.join(voicesDir, 'fa_IR-amir-medium.onnx.json'), '{}');

let engine: http.Server;
let engineUrl = '';

function listen(server: http.Server): Promise<string> {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

async function post(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${engineUrl}/v1/tts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-engine-secret': SECRET, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeAll(async () => {
  Object.assign(process.env, { ENGINE_SHARED_SECRET: SECRET, PIPER_BIN: fakePiper, PIPER_VOICES_DIR: voicesDir });
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createServer } = require('../../deploy/snapdeploy/engine-server.js');
  engine = createServer();
  engineUrl = await listen(engine);
});

afterAll(async () => {
  await new Promise((resolve) => engine.close(resolve));
  for (const key of ['ENGINE_SHARED_SECRET', 'PIPER_BIN', 'PIPER_VOICES_DIR']) delete process.env[key];
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('piperRemoteConfig', () => {
  it('is off when unset, and refuses insecure URLs and short secrets', () => {
    expect(piperRemoteConfig({})).toBeNull();
    expect(() => piperRemoteConfig({ PIPER_REMOTE_URL: 'http://engine.example.com', PIPER_REMOTE_SECRET: SECRET })).toThrow(/https/);
    expect(() => piperRemoteConfig({ PIPER_REMOTE_URL: 'https://engine.example.com', PIPER_REMOTE_SECRET: 'short' })).toThrow(/24/);
    expect(piperRemoteConfig({ PIPER_REMOTE_URL: 'https://engine.example.com/', ENGINE_SHARED_SECRET: SECRET })).toMatchObject({ url: 'https://engine.example.com', secret: SECRET });
    expect(piperRemoteConfig({ PIPER_REMOTE_URL: 'http://127.0.0.1:3001', PIPER_REMOTE_SECRET: SECRET })?.url).toBe('http://127.0.0.1:3001');
  });

  it('leaves local mode unchanged when PIPER_REMOTE_URL is not set', () => {
    expect(new PiperTTSProvider({ bin: fakePiper, voicesDir, env: {} }).getMode()).toBe('local');
  });
});

describe('engine-server.js', () => {
  it('reports health without a secret', async () => {
    const res = await fetch(`${engineUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, service: 'sina-engine', piper: true });
  });

  it('requires the shared secret, JSON, a known voice and bounded input', async () => {
    expect((await post({ text: PERSIAN }, { 'x-engine-secret': 'wrong' })).status).toBe(401);
    expect((await post({ text: PERSIAN }, { 'x-engine-secret': '' })).status).toBe(401);
    expect((await post({ text: PERSIAN }, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await post({ text: PERSIAN, voice: '../../etc/passwd' })).status).toBe(400);
    expect((await post({ text: PERSIAN, voice: 'fa_IR-ganji-medium' })).status).toBe(400);
    expect((await post({ text: 'س'.repeat(1001) })).status).toBe(400);
    expect((await post({ text: PERSIAN, format: 'ogg' })).status).toBe(400);
    expect((await post({ text: PERSIAN, lengthScale: 9 })).status).toBe(400);
    expect((await post('{"text":')).status).toBe(400);
    expect((await post(JSON.stringify({ text: 'a'.repeat(20000) }))).status).toBe(413);
    expect((await fetch(`${engineUrl}/v1/other`, { method: 'POST' })).status).toBe(404);
  });

  it('synthesizes WAV with the length scale passed to piper', async () => {
    const res = await post({ text: PERSIAN, lengthScale: 0.5 });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    expect(Number(res.headers.get('x-duration-sec'))).toBeCloseTo(1, 2);
    const audio = Buffer.from(await res.arrayBuffer());
    expect(audio.toString('ascii', 0, 4)).toBe('RIFF');
    const logged = JSON.parse(fs.readFileSync(argsLog, 'utf8'));
    expect(logged.text).toBe(PERSIAN);
    expect(logged.args).toEqual(expect.arrayContaining(['--length-scale', '0.5', '-f', '-']));
  });
});

describe('PiperTTSProvider remote mode', () => {
  it('registers without probing and synthesizes through the engine', async () => {
    const provider = new PiperTTSProvider({ env: { PIPER_REMOTE_URL: engineUrl, PIPER_REMOTE_SECRET: SECRET } });
    await provider.initialize();
    expect(provider.getMode()).toBe('remote');
    expect(await provider.isAvailable()).toBe(true);
    const result = await provider.synthesize({ text: PERSIAN, speed: 2 });
    expect(result.audio.toString('ascii', 0, 4)).toBe('RIFF');
    expect(result.mimeType).toBe('audio/wav');
    expect(result.voice).toBe('fa_IR-amir-medium');
    expect(result.durationSec).toBeCloseTo(1, 2);
    expect(JSON.parse(fs.readFileSync(argsLog, 'utf8')).args).toEqual(expect.arrayContaining(['--length-scale', '0.5']));
  });

  it('still enforces voice licensing and Persian-only input before calling the engine', async () => {
    const provider = new PiperTTSProvider({ env: { PIPER_REMOTE_URL: engineUrl, PIPER_REMOTE_SECRET: SECRET } });
    await expect(provider.synthesize({ text: PERSIAN, voice: 'ganji' })).rejects.toMatchObject({ code: 'TTS_VOICE_NOT_ALLOWED' });
    await expect(provider.synthesize({ text: 'hello there' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('maps a wrong secret, a wake page and an unreachable engine to a retryable 503', async () => {
    const wrong = new PiperTTSProvider({ env: { PIPER_REMOTE_URL: engineUrl, PIPER_REMOTE_SECRET: 'x'.repeat(30) } });
    await expect(wrong.synthesize({ text: PERSIAN })).rejects.toMatchObject({ statusCode: 503, code: 'TTS_ENGINE_UNAVAILABLE' });

    const wake = http.createServer((_req, res) => { res.writeHead(503, { 'content-type': 'text/html' }); res.end('<html>Waking up your container…</html>'); });
    const wakeUrl = await listen(wake);
    const sleeping = new PiperTTSProvider({ env: { PIPER_REMOTE_URL: wakeUrl, PIPER_REMOTE_SECRET: SECRET } });
    await expect(sleeping.synthesize({ text: PERSIAN })).rejects.toMatchObject({ statusCode: 503, code: 'TTS_ENGINE_UNAVAILABLE' });
    expect(await sleeping.isAvailable()).toBe(false);
    await new Promise((resolve) => wake.close(resolve));

    const gone = new PiperTTSProvider({ env: { PIPER_REMOTE_URL: wakeUrl, PIPER_REMOTE_SECRET: SECRET } });
    await expect(gone.synthesize({ text: PERSIAN })).rejects.toMatchObject({ statusCode: 503, retryable: true });
  });
});
