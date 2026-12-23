/**
 * SINA AI STUDIO - minimal client for a public Gradio (5.x) Space's HTTP API.
 *
 * Original SINA code, used by the hf_space_image / hf_space_3d adapters.
 * Only the documented Gradio REST flow is used:
 *   POST {base}/gradio_api/upload               multipart "files"   -> ["<server path>"]
 *   POST {base}/gradio_api/call/{api}           { data: [...] }     -> { event_id }
 *   GET  {base}/gradio_api/call/{api}/{event}   text/event-stream   -> event: complete | error
 * Safety: the Space id is validated and mapped to its *.hf.space host; output
 * files are fetched by path from that same base (remote urls are ignored); bodies are size-capped and
 * every call is time-limited. An optional server-side token (HF_SPACE_TOKEN)
 * is sent as a bearer header; it is never required and never logged.
 */

export type FetchLike = (input: string, init?: any) => Promise<any>;

export interface GradioFileData {
  path: string;
  url?: string;
  orig_name?: string;
  mime_type?: string;
  meta?: { _type: 'gradio.FileData' };
}

export class HfSpaceError extends Error {
  constructor(public readonly code: string, message: string, public readonly statusCode = 502, public readonly retryable = false) {
    super(message);
    this.name = 'HfSpaceError';
  }
}

const SPACE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/;

/** "owner/name" -> "https://owner-name.hf.space" (Hugging Face's public Space host). */
export function spaceBaseUrl(spaceId: string): string {
  const id = String(spaceId || '').trim();
  if (!SPACE_ID.test(id)) throw new HfSpaceError('HF_SPACE_BAD_ID', 'Space id must look like "owner/name"', 500);
  const host = id.replace('/', '-').replace(/[_.]/g, '-').toLowerCase();
  return `https://${host}.hf.space`;
}

/** Maps a Gradio error text to a stable code (quota, asleep, safety, other). */
export function classifySpaceError(message: string | undefined, status?: number): { code: string; retryable: boolean } {
  const text = String(message || '').toLowerCase();
  if (/quota|exceeded your gpu|gpu (time|usage)|zerogpu/.test(text)) return { code: 'HF_SPACE_QUOTA', retryable: true };
  if (status === 404 || status === 503 || /sleep|paused|building|starting|not running/.test(text)) return { code: 'HF_SPACE_UNAVAILABLE', retryable: true };
  if (/not allowed|safety|مجاز نیست/.test(text)) return { code: 'HF_SPACE_REFUSED', retryable: false };
  return { code: 'HF_SPACE_ERROR', retryable: (status || 0) >= 500 };
}

async function readCappedBody(response: any, maxBytes: number): Promise<Buffer> {
  const declared = Number(response.headers?.get?.('content-length') || 0);
  if (declared && declared > maxBytes) throw new HfSpaceError('HF_SPACE_TOO_LARGE', `Space response is ${declared} bytes, over the ${maxBytes} byte cap`);
  const reader = response.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) throw new HfSpaceError('HF_SPACE_TOO_LARGE', 'Space response is over the size cap');
    return buf;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new HfSpaceError('HF_SPACE_TOO_LARGE', 'Space response is over the size cap');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

/** Parses a Gradio SSE body into its terminal event. */
export function parseGradioEvents(body: string): { event: 'complete' | 'error'; data: unknown } | null {
  let current = '';
  let last: { event: 'complete' | 'error'; data: unknown } | null = null;
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith('event:')) current = line.slice(6).trim();
    else if (line.startsWith('data:') && (current === 'complete' || current === 'error')) {
      const raw = line.slice(5).trim();
      let data: unknown = raw;
      try { data = JSON.parse(raw); } catch { /* keep raw text */ }
      last = { event: current, data };
    }
  }
  return last;
}

export interface GradioSpaceClientOptions {
  spaceId: string;
  token?: string;
  timeoutMs: number;
  maxBytes: number;
  fetchImpl?: FetchLike;
  /** Local development / tests only: a loopback Gradio server instead of *.hf.space. */
  localBaseUrl?: string;
}

export class GradioSpaceClient {
  readonly base: string;
  private readonly fetchImpl: FetchLike;

  constructor(private readonly options: GradioSpaceClientOptions) {
    const local = options.localBaseUrl && /^http:\/\/(127\.0\.0\.1|localhost)(:\d{2,5})?$/.test(options.localBaseUrl.replace(/\/$/, ''));
    this.base = local ? String(options.localBaseUrl).replace(/\/$/, '') : spaceBaseUrl(options.spaceId);
    this.fetchImpl = options.fetchImpl || (globalThis as any).fetch;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { ...(this.options.token ? { Authorization: `Bearer ${this.options.token}` } : {}), ...extra };
  }

  private signal(parent?: AbortSignal, ms = this.options.timeoutMs): AbortSignal {
    const timeout = AbortSignal.timeout(ms);
    return parent ? (AbortSignal as any).any([parent, timeout]) : timeout;
  }

  private async send(url: string, init: any, what: string): Promise<any> {
    let res: any;
    try {
      res = await this.fetchImpl(url, { redirect: 'error', ...init });
    } catch (error: any) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new HfSpaceError(timedOut ? 'HF_SPACE_TIMEOUT' : 'HF_SPACE_UNREACHABLE', `${what}: Space ${timedOut ? 'timed out' : 'is unreachable'}`, 504, true);
    }
    if (!res.ok) {
      const { code, retryable } = classifySpaceError(undefined, res.status);
      throw new HfSpaceError(code, `${what}: Space returned HTTP ${res.status}`, res.status === 404 || res.status === 503 ? 503 : 502, retryable);
    }
    return res;
  }

  /** True when the Space answers its API info route (it may still be cold). */
  async isReachable(signal?: AbortSignal): Promise<boolean> {
    try {
      await this.send(`${this.base}/gradio_api/info`, { headers: this.headers({ Accept: 'application/json' }), signal: this.signal(signal, 15000) }, 'info');
      return true;
    } catch {
      return false;
    }
  }

  async upload(bytes: Buffer, fileName: string, mime: string, signal?: AbortSignal): Promise<GradioFileData> {
    const form = new FormData();
    form.append('files', new Blob([new Uint8Array(bytes)], { type: mime }), fileName);
    const res = await this.send(`${this.base}/gradio_api/upload`, { method: 'POST', headers: this.headers(), body: form, signal: this.signal(signal) }, 'upload');
    const paths = JSON.parse((await readCappedBody(res, 64 * 1024)).toString('utf8'));
    if (!Array.isArray(paths) || typeof paths[0] !== 'string') throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'upload: unexpected response');
    return { path: paths[0], orig_name: fileName, mime_type: mime, meta: { _type: 'gradio.FileData' } };
  }

  /** Calls a named endpoint and resolves with its output array. */
  async predict(apiName: string, data: unknown[], signal?: AbortSignal): Promise<unknown[]> {
    const api = apiName.replace(/^\//, '');
    if (!/^[A-Za-z0-9_]{1,64}$/.test(api)) throw new HfSpaceError('HF_SPACE_BAD_API', 'Invalid endpoint name', 500);
    const sig = this.signal(signal);
    const start = await this.send(`${this.base}/gradio_api/call/${api}`, {
      method: 'POST', headers: this.headers({ 'Content-Type': 'application/json', Accept: 'application/json' }),
      body: JSON.stringify({ data }), signal: sig,
    }, 'call');
    const started = JSON.parse((await readCappedBody(start, 64 * 1024)).toString('utf8'));
    const eventId = String(started?.event_id || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(eventId)) throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'call: no event id');
    const stream = await this.send(`${this.base}/gradio_api/call/${api}/${eventId}`, {
      headers: this.headers({ Accept: 'text/event-stream' }), signal: sig,
    }, 'result');
    const body = (await readCappedBody(stream, 1024 * 1024)).toString('utf8');
    const final = parseGradioEvents(body);
    if (!final) throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'result: stream ended without a result', 502, true);
    if (final.event === 'error') {
      const message = typeof final.data === 'string' ? final.data : (final.data as any)?.message || (final.data as any)?.error || 'Space reported an error';
      const { code, retryable } = classifySpaceError(String(message));
      const status = code === 'HF_SPACE_REFUSED' ? 400 : code === 'HF_SPACE_QUOTA' ? 429 : 502;
      throw new HfSpaceError(code, `Space error: ${String(message).slice(0, 300)}`, status, retryable);
    }
    if (!Array.isArray(final.data)) throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'result: output is not a list');
    return final.data;
  }

  /** Downloads an output file. The url is rebuilt from this Space's base and the file path only. */
  async download(file: unknown, maxBytes = this.options.maxBytes, signal?: AbortSignal): Promise<{ bytes: Buffer; contentType: string }> {
    const path = String((file as GradioFileData | null)?.path || '');
    if (!path || path.length > 1024 || path.includes('..') || /[\s?#]|:\/\//.test(path)) {
      throw new HfSpaceError('HF_SPACE_BAD_RESPONSE', 'Output has no usable file path');
    }
    const url = `${this.base}/gradio_api/file=${encodeURI(path)}`;
    const res = await this.send(url, { headers: this.headers(), signal: this.signal(signal) }, 'download');
    return { bytes: await readCappedBody(res, maxBytes), contentType: String(res.headers?.get?.('content-type') || '') };
  }
}
