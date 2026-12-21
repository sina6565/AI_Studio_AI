import { spawn } from 'child_process';
import crypto from 'crypto';
const uuidv4 = (): string => crypto.randomUUID();
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import logger from '../../utils/logger';
import {
  IProvider, ProviderConfig, ImageGenParams, VideoGenParams, AudioGenParams,
  TTSParams, GeneratedContent, RateLimitStatus, ValidationResult,
} from '../interfaces/IProvider';
import {
  DEFAULT_PIPER_VOICE, PIPER_VOICES, PIPER_VOICES_BASE_URL, PIPER_VOICES_REVISION, PiperVoice,
  allowedPiperVoices, findPiperVoice, piperVoiceUrls,
} from './voices';
import { detectSpeechLanguage } from './language';

/**
 * Self-hosted Persian text-to-speech with Piper (OHF-Voice/piper1-gpl).
 *
 * Licensing: piper-tts is GPL-3.0-or-later. SINA never links or imports it; the
 * backend runs the unmodified `piper` executable as a separate process and
 * talks to it only through stdin (text) and stdout (WAV bytes). See
 * docs/TTS_PIPER.md.
 *
 * Memory (Render free, 512 MB): one synthesis runs at a time and each run is a
 * short-lived process that loads exactly one medium voice (~190 MB peak RSS)
 * and exits, so nothing stays resident between requests.
 */

export type PiperAudioFormat = 'wav' | 'mp3';

export interface PiperSynthesisResult {
  audio: Buffer;
  format: PiperAudioFormat;
  mimeType: string;
  voice: string;
  durationSec: number;
  latencyMs: number;
}

export interface PiperOptions {
  bin?: string;
  lameBin?: string;
  voicesDir?: string;
  defaultVoice?: string;
  timeoutMs?: number;
  maxChars?: number;
  baseUrl?: string;
  revision?: string;
  hfToken?: string;
  env?: NodeJS.ProcessEnv;
}

class PiperError extends Error {
  constructor(message: string, readonly statusCode: number, readonly code: string, readonly retryable = false) {
    super(message);
    this.name = 'PiperError';
  }
}

interface ProcessResult { code: number | null; stdout: Buffer; stderr: string }

function runProcess(bin: string, args: string[], input: Buffer | string | undefined, timeoutMs: number): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new PiperError(`${path.basename(bin)} timed out after ${timeoutMs} ms`, 504, 'TTS_TIMEOUT', true));
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => { if (stderr.length < 4000) stderr += chunk.toString('utf8'); });
    child.on('error', (error: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error.code === 'ENOENT'
        ? new PiperError(`${bin} is not installed`, 503, 'TTS_BINARY_MISSING')
        : error);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout: Buffer.concat(out), stderr });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input ?? '');
  });
}

async function sha256File(file: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
}

/** Duration of a PCM WAV from its header (0 when it cannot be read). */
export function wavDurationSec(wav: Buffer): number {
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') return 0;
  let offset = 12;
  let byteRate = 0;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === 'fmt ') byteRate = wav.readUInt32LE(offset + 16);
    if (id === 'data') {
      const dataBytes = Math.min(size, wav.length - offset - 8);
      return byteRate ? dataBytes / byteRate : 0;
    }
    offset += 8 + size + (size % 2);
  }
  return 0;
}

export class PiperTTSProvider implements IProvider {
  readonly name = 'piper';
  readonly capabilities = ['text_to_speech'];

  private readonly bin: string;
  private readonly lameBin: string;
  private readonly voicesDir: string;
  private readonly timeoutMs: number;
  private readonly maxChars: number;
  private readonly baseUrl: string;
  private readonly revision: string;
  private readonly hfToken: string;
  private readonly env: NodeJS.ProcessEnv;
  private defaultVoice: string;
  private queue: Promise<unknown> = Promise.resolve();
  private downloads = new Map<string, Promise<void>>();
  private binaryAvailable?: boolean;

  constructor(options: PiperOptions = {}) {
    const env = options.env ?? process.env;
    this.env = env;
    this.bin = options.bin || env.PIPER_BIN || 'piper';
    this.lameBin = options.lameBin || env.PIPER_LAME_BIN || 'lame';
    this.voicesDir = options.voicesDir || env.PIPER_VOICES_DIR || path.join(os.tmpdir(), 'sina-piper-voices');
    this.timeoutMs = options.timeoutMs || Number(env.PIPER_TIMEOUT_MS || 120000);
    this.maxChars = options.maxChars || Number(env.PIPER_MAX_CHARS || 1000);
    this.baseUrl = options.baseUrl || env.PIPER_VOICES_BASE_URL || PIPER_VOICES_BASE_URL;
    this.revision = options.revision || env.PIPER_VOICES_REVISION || PIPER_VOICES_REVISION;
    // Public voices need no token; HF_TOKEN is only sent when present.
    this.hfToken = options.hfToken ?? (env.HF_TOKEN || '');
    const allowed = allowedPiperVoices(env);
    const requested = findPiperVoice(options.defaultVoice || env.PIPER_DEFAULT_VOICE || DEFAULT_PIPER_VOICE);
    this.defaultVoice = requested && allowed.some((v) => v.id === requested.id) ? requested.id : (allowed[0]?.id || '');
  }

  async initialize(_config?: ProviderConfig): Promise<void> {
    if (!this.defaultVoice) throw new PiperError('No Piper voice is allowed by the current license settings', 503, 'TTS_NO_VOICES');
    if (!(await this.isAvailable())) throw new PiperError(`Piper executable "${this.bin}" was not found`, 503, 'TTS_BINARY_MISSING');
  }

  /** True when the piper executable answers `--version`. Cached after the first probe. */
  async isAvailable(): Promise<boolean> {
    if (this.binaryAvailable !== undefined) return this.binaryAvailable;
    try {
      const result = await runProcess(this.bin, ['--version'], undefined, 15000);
      this.binaryAvailable = result.code === 0;
    } catch {
      this.binaryAvailable = false;
    }
    return this.binaryAvailable;
  }

  getDefaultVoice(): string { return this.defaultVoice; }
  getVoicesDir(): string { return this.voicesDir; }

  /** Catalog with license class, whether this deployment serves it and whether it is cached. */
  listVoices(): Array<Record<string, unknown>> {
    const allowed = new Set(allowedPiperVoices(this.env).map((v) => v.id));
    return PIPER_VOICES.map((voice) => ({
      id: voice.id,
      name: voice.name,
      provider: this.name,
      language: voice.language,
      locale: voice.locale,
      quality: voice.quality,
      sampleRate: voice.sampleRate,
      enabled: allowed.has(voice.id),
      default: voice.id === this.defaultVoice,
      downloaded: this.isCached(voice),
      sizeBytes: voice.onnxBytes,
      license: { dataset: voice.datasetLicense, class: voice.licenseClass, note: voice.licenseNote, datasetUrl: voice.datasetUrl },
    }));
  }

  resolveVoice(requested?: string): PiperVoice {
    const id = requested ? findPiperVoice(requested)?.id : this.defaultVoice;
    const voice = allowedPiperVoices(this.env).find((v) => v.id === id);
    if (!voice) {
      const known = findPiperVoice(requested);
      throw new PiperError(
        known
          ? `Voice "${known.id}" is not enabled (license class: ${known.licenseClass})`
          : `Unknown Piper voice "${requested}"`,
        400, 'TTS_VOICE_NOT_ALLOWED',
      );
    }
    return voice;
  }

  private voiceFiles(voice: PiperVoice): { onnx: string; config: string } {
    return { onnx: path.join(this.voicesDir, `${voice.id}.onnx`), config: path.join(this.voicesDir, `${voice.id}.onnx.json`) };
  }

  private isCached(voice: PiperVoice): boolean {
    const files = this.voiceFiles(voice);
    try {
      return fs.statSync(files.onnx).size === voice.onnxBytes && fs.existsSync(files.config);
    } catch {
      return false;
    }
  }

  /** Download (once, deduplicated) and SHA-256-verify a voice into the cache. */
  async ensureVoice(voice: PiperVoice): Promise<{ onnx: string; config: string }> {
    const files = this.voiceFiles(voice);
    if (this.isCached(voice)) return files;
    let pending = this.downloads.get(voice.id);
    if (!pending) {
      pending = this.download(voice, files).finally(() => this.downloads.delete(voice.id));
      this.downloads.set(voice.id, pending);
    }
    await pending;
    return files;
  }

  private async download(voice: PiperVoice, files: { onnx: string; config: string }): Promise<void> {
    await fs.promises.mkdir(this.voicesDir, { recursive: true });
    const urls = piperVoiceUrls(voice, this.baseUrl, this.revision);
    const started = Date.now();
    logger.info('[Piper] Downloading voice', { voice: voice.id, bytes: voice.onnxBytes });
    for (const [kind, url, target, sha] of [
      ['config', urls.config, files.config, voice.configSha256],
      ['onnx', urls.onnx, files.onnx, voice.onnxSha256],
    ] as const) {
      const tmp = `${target}.${process.pid}.${Date.now()}.part`;
      try {
        const headers: Record<string, string> = { 'User-Agent': 'sina-ai-studio-piper' };
        if (this.hfToken) headers.Authorization = `Bearer ${this.hfToken}`;
        const response = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(Math.max(this.timeoutMs, 300000)) });
        if (!response.ok || !response.body) {
          throw new PiperError(`Voice ${kind} download failed (HTTP ${response.status})`, 502, 'TTS_VOICE_DOWNLOAD_FAILED', true);
        }
        await pipeline(Readable.fromWeb(response.body as any), fs.createWriteStream(tmp));
        const actual = await sha256File(tmp);
        if (actual !== sha) throw new PiperError(`Voice ${kind} checksum mismatch for ${voice.id}`, 502, 'TTS_VOICE_CHECKSUM');
        await fs.promises.rename(tmp, target);
      } catch (error) {
        await fs.promises.rm(tmp, { force: true });
        throw error;
      }
    }
    logger.info('[Piper] Voice ready', { voice: voice.id, ms: Date.now() - started });
  }

  /** Serialise work so at most one Piper process (one voice) is in memory. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async synthesize(params: TTSParams & { format?: string }): Promise<PiperSynthesisResult> {
    const validation = await this.validateInput('text_to_speech', params);
    if (!validation.valid) throw new PiperError(validation.errors?.join('; ') || 'Invalid text-to-speech input', 400, 'INVALID_INPUT');
    const format: PiperAudioFormat = String(params.format || 'wav').toLowerCase() === 'mp3' ? 'mp3' : 'wav';
    const voice = this.resolveVoice(params.voice);
    const files = await this.ensureVoice(voice);
    const text = String(params.text).replace(/\s+/g, ' ').trim();
    const speed = Number(params.speed);
    const args = ['-m', files.onnx, '-c', files.config, '-f', '-'];
    if (Number.isFinite(speed) && speed > 0) args.push('--length-scale', String(Math.min(2, Math.max(0.5, 1 / speed))));

    return this.exclusive(async () => {
      const started = Date.now();
      const result = await runProcess(this.bin, args, text, this.timeoutMs);
      if (result.code !== 0 || result.stdout.length < 100 || result.stdout.toString('ascii', 0, 4) !== 'RIFF') {
        logger.warn('[Piper] Synthesis failed', { code: result.code, stderr: result.stderr.slice(-500) });
        throw new PiperError('Piper synthesis failed', 502, 'TTS_SYNTHESIS_FAILED', true);
      }
      const wav = result.stdout;
      const durationSec = wavDurationSec(wav);
      let audio = wav;
      if (format === 'mp3') {
        const mp3 = await runProcess(this.lameBin, ['--quiet', '-V', '5', '-', '-'], wav, this.timeoutMs);
        if (mp3.code !== 0 || !mp3.stdout.length) throw new PiperError('MP3 encoding failed', 502, 'TTS_MP3_FAILED');
        audio = mp3.stdout;
      }
      return {
        audio, format, voice: voice.id, durationSec, latencyMs: Date.now() - started,
        mimeType: format === 'mp3' ? 'audio/mpeg' : 'audio/wav',
      };
    });
  }

  async synthesizeSpeech(params: TTSParams & { format?: string }): Promise<GeneratedContent> {
    const result = await this.synthesize(params);
    return {
      id: uuidv4(),
      url: `data:${result.mimeType};base64,${result.audio.toString('base64')}`,
      format: result.mimeType,
      duration: result.durationSec,
      size: result.audio.length,
      metadata: {
        provider: this.name, voice: result.voice, language: 'fa', latencyMs: result.latencyMs,
        encoding: 'base64-data-url', engine: 'piper-tts (GPL-3.0-or-later, separate process)',
      },
    };
  }

  async validateInput(type: string, input: any): Promise<ValidationResult> {
    if (type !== 'text_to_speech') return { valid: false, errors: [`Piper does not support ${type}`] };
    const text = typeof input?.text === 'string' ? input.text.trim() : '';
    if (!text) return { valid: false, errors: ['Text is required for text-to-speech'] };
    if (text.length > this.maxChars) return { valid: false, errors: [`Text exceeds the ${this.maxChars} character limit`] };
    const language = detectSpeechLanguage(text, input?.language);
    if (language !== 'fa') return { valid: false, errors: [`Piper serves Persian (fa) only; "${language}" is not supported`] };
    if (input?.format && !['wav', 'mp3'].includes(String(input.format).toLowerCase())) {
      return { valid: false, errors: ['format must be "wav" or "mp3"'] };
    }
    return { valid: true };
  }

  async healthCheck(): Promise<boolean> { return Boolean(this.defaultVoice) && this.isAvailable(); }
  async validateCredentials(): Promise<boolean> { return this.healthCheck(); }
  async getRateLimit(): Promise<RateLimitStatus> { return { remaining: Number.MAX_SAFE_INTEGER, resetTime: 0, limit: Number.MAX_SAFE_INTEGER }; }

  private unsupported(capability: string): never {
    throw new Error(`Piper provider does not implement ${capability}`);
  }
  async generateImage(_params: ImageGenParams): Promise<GeneratedContent> { return this.unsupported('image generation'); }
  async generateVideo(_params: VideoGenParams): Promise<GeneratedContent> { return this.unsupported('video generation'); }
  async generateAudio(_params: AudioGenParams): Promise<GeneratedContent> { return this.unsupported('audio generation'); }
}
