#!/usr/bin/env node
'use strict';
/**
 * SINA engine container (SnapDeploy second container): Persian text-to-speech
 * with the unmodified `piper` executable (GPL-3.0-or-later, run as a separate
 * process, never linked) and `lame` for MP3. No npm dependencies.
 *
 *   GET  /health   public  { ok, service, piper }
 *   POST /v1/tts   needs header x-engine-secret = ENGINE_SHARED_SECRET
 *                  JSON { text, voice?, format?: wav|mp3, lengthScale?: 0.5..2 }
 *                  -> audio bytes (audio/wav | audio/mpeg), x-duration-sec header
 *
 * The API container calls it when PIPER_REMOTE_URL / PIPER_REMOTE_SECRET are set.
 * Env: ENGINE_SHARED_SECRET (required, >= 24 chars), PORT (3000), PIPER_BIN,
 * PIPER_LAME_BIN, PIPER_VOICES_DIR, PIPER_DEFAULT_VOICE, ENGINE_TTS_MAX_CHARS
 * (1000), ENGINE_TTS_TIMEOUT_MS (90000).
 */
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const env = process.env;
const SECRET = String(env.ENGINE_SHARED_SECRET || '');
const PORT = Number(env.PORT || 3000);
const HOST = env.HOST || '0.0.0.0';
const PIPER_BIN = env.PIPER_BIN || 'piper';
const LAME_BIN = env.PIPER_LAME_BIN || 'lame';
const VOICES_DIR = env.PIPER_VOICES_DIR || '/app/piper-voices';
const DEFAULT_VOICE = env.PIPER_DEFAULT_VOICE || 'fa_IR-amir-medium';
const MAX_CHARS = Math.min(Number(env.ENGINE_TTS_MAX_CHARS) || 1000, 5000);
const TIMEOUT_MS = Math.min(Number(env.ENGINE_TTS_TIMEOUT_MS) || 90000, 300000);
const MAX_BODY_BYTES = 16 * 1024;
const MAX_AUDIO_BYTES = 16 * 1024 * 1024;
const VOICE_RE = /^[a-z]{2}_[A-Z]{2}-[a-z0-9_]{1,40}-(x_low|low|medium|high)$/;

function run(bin, args, input, limit) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    let size = 0;
    let stderr = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Object.assign(new Error('timeout'), { status: 504 })); }, TIMEOUT_MS);
    child.stdout.on('data', (c) => {
      size += c.length;
      if (size > limit) { child.kill('SIGKILL'); return; }
      out.push(c);
    });
    child.stderr.on('data', (c) => { if (stderr.length < 2000) stderr += c; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (size > limit) return reject(Object.assign(new Error('output too large'), { status: 502 }));
      resolve({ code, stdout: Buffer.concat(out), stderr });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input || '');
  });
}

function wavDurationSec(wav) {
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF') return 0;
  const byteRate = wav.readUInt32LE(28);
  return byteRate ? Math.max(0, wav.length - 44) / byteRate : 0;
}

function secretOk(given) {
  const a = crypto.createHash('sha256').update(String(given || '')).digest();
  const b = crypto.createHash('sha256').update(SECRET).digest();
  return crypto.timingSafeEqual(a, b);
}

function send(res, status, body, headers = {}) {
  const data = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': data.length, 'cache-control': 'no-store', ...headers });
  res.end(data);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    const onData = (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        req.off('data', onData);
        req.resume(); // drain the rest, then answer 413
        reject(Object.assign(new Error('body too large'), { status: 413 }));
        return;
      }
      chunks.push(c);
    };
    req.on('data', onData);
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(Object.assign(new Error('invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

let piperOk = null;
async function piperAvailable() {
  if (piperOk === null) {
    try { piperOk = (await run(PIPER_BIN, ['--version'], '', 4096)).code === 0; } catch { piperOk = false; }
  }
  return piperOk;
}

let busy = false;
async function tts(req, res) {
  if (!secretOk(req.headers['x-engine-secret'])) return send(res, 401, { error: 'UNAUTHORIZED' });
  if (!/^application\/json/i.test(String(req.headers['content-type'] || ''))) return send(res, 415, { error: 'JSON_REQUIRED' });
  const body = await readJson(req);
  const text = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  if (!text || text.length > MAX_CHARS) return send(res, 400, { error: 'TEXT_INVALID', maxChars: MAX_CHARS });
  const voice = body.voice === undefined ? DEFAULT_VOICE : String(body.voice);
  const onnx = path.join(VOICES_DIR, `${voice}.onnx`);
  if (!VOICE_RE.test(voice) || !fs.existsSync(onnx) || !fs.existsSync(`${onnx}.json`)) return send(res, 400, { error: 'VOICE_NOT_AVAILABLE' });
  const format = body.format === 'mp3' ? 'mp3' : body.format === undefined || body.format === 'wav' ? 'wav' : null;
  if (!format) return send(res, 400, { error: 'FORMAT_INVALID' });
  const args = ['-m', onnx, '-c', `${onnx}.json`, '-f', '-'];
  if (body.lengthScale !== undefined) {
    const ls = Number(body.lengthScale);
    if (!Number.isFinite(ls) || ls < 0.5 || ls > 2) return send(res, 400, { error: 'LENGTH_SCALE_INVALID' });
    args.push('--length-scale', String(ls));
  }
  // One synthesis at a time keeps a 512 MB container safe (one voice in memory).
  if (busy) return send(res, 429, { error: 'BUSY' }, { 'retry-after': '5' });
  busy = true;
  try {
    const wav = await run(PIPER_BIN, args, text, MAX_AUDIO_BYTES);
    if (wav.code !== 0 || wav.stdout.length < 100 || wav.stdout.toString('ascii', 0, 4) !== 'RIFF') {
      console.warn('[engine] piper failed', wav.code, wav.stderr.slice(-300));
      return send(res, 502, { error: 'SYNTHESIS_FAILED' });
    }
    let audio = wav.stdout;
    if (format === 'mp3') {
      const mp3 = await run(LAME_BIN, ['--quiet', '-V', '5', '-', '-'], audio, MAX_AUDIO_BYTES);
      if (mp3.code !== 0 || !mp3.stdout.length) return send(res, 502, { error: 'MP3_FAILED' });
      audio = mp3.stdout;
    }
    return send(res, 200, audio, {
      'content-type': format === 'mp3' ? 'audio/mpeg' : 'audio/wav',
      'x-duration-sec': wavDurationSec(wav.stdout).toFixed(3),
      'x-voice': voice,
    });
  } finally {
    busy = false;
  }
}

function createServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = (req.url || '/').split('?')[0];
      if (req.method === 'GET' && (url === '/health' || url === '/')) {
        return send(res, 200, { ok: true, service: 'sina-engine', piper: await piperAvailable() });
      }
      if (req.method === 'POST' && url === '/v1/tts') return await tts(req, res);
      return send(res, 404, { error: 'NOT_FOUND' });
    } catch (error) {
      const status = error && error.status ? error.status : error && error.code === 'ENOENT' ? 503 : 500;
      if (!res.headersSent) send(res, status, { error: status === 503 ? 'PIPER_MISSING' : status === 500 ? 'INTERNAL' : String(error.message) });
    }
  });
  server.requestTimeout = TIMEOUT_MS + 10000;
  server.headersTimeout = 15000;
  return server;
}

if (require.main === module) {
  if (SECRET.length < 24) {
    console.error('[engine] ENGINE_SHARED_SECRET must be set (at least 24 characters); refusing to start.');
    process.exit(1);
  }
  createServer().listen(PORT, HOST, () => console.log(`[engine] listening on ${HOST}:${PORT}`));
}

module.exports = { createServer };
