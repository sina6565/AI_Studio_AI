/**
 * Public demo: call the free SINA Hugging Face ZeroGPU Spaces straight from the
 * visitor's browser with @gradio/client. No token is used or shipped: each
 * visitor runs on their own anonymous Hugging Face quota.
 *
 * Nothing here runs until the visitor presses "Try it live" (the client library
 * is code-split and loaded on that press), so the page itself makes no request
 * to Hugging Face. Set VITE_HF_IMAGE_SPACE / VITE_HF_3D_SPACE to another
 * "owner/name", or to "off" to hide a panel.
 */
export type HfKind = 'image' | 'character';

const DEFAULT_SPACES: Record<HfKind, string> = {
  image: 'sinasaket3535/sina-image',
  character: 'sinasaket3535/sina-3d',
};

const SPACE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/;

function envSpace(kind: HfKind): string | undefined {
  const env = (import.meta.env || {}) as Record<string, string | undefined>;
  return kind === 'image' ? env.VITE_HF_IMAGE_SPACE : env.VITE_HF_3D_SPACE;
}

/** The Space id for a panel, or null when the panel is switched off. */
export function spaceFor(kind: HfKind, raw: string | undefined = envSpace(kind)): string | null {
  const value = String(raw ?? DEFAULT_SPACES[kind]).trim();
  if (!value || value === 'off' || value === 'false') return null;
  return SPACE_ID.test(value) ? value : null;
}

export function spacePageUrl(id: string): string {
  return `https://huggingface.co/spaces/${id}`;
}

export type HfFailure = 'quota' | 'asleep' | 'refused' | 'network' | 'unknown';

/** Turns whatever @gradio/client threw into one of a few honest reasons. */
export function classifyHfError(error: unknown): HfFailure {
  const e = (error && typeof error === 'object' ? error : {}) as { message?: unknown; title?: unknown };
  const text = String(e.message || e.title || error || '').toLowerCase();
  if (/quota|exceeded|zerogpu|gpu (time|usage)|too many requests|429/.test(text)) return 'quota';
  if (/sleep|paused|building|starting|not running|timeout|timed out|503|404|could not (resolve|get) config|space metadata/.test(text)) return 'asleep';
  if (/not allowed|safety|مجاز نیست|empty surface|no foreground/.test(text)) return 'refused';
  if (/network|failed to fetch|load failed|cors/.test(text)) return 'network';
  return 'unknown';
}

export interface FileOut { url?: string; path?: string }
interface GradioApp { predict: (endpoint: string, data: Record<string, unknown>) => Promise<{ data: unknown[] }> }

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    p.then((v) => { clearTimeout(id); resolve(v); }, (e) => { clearTimeout(id); reject(e); });
  });
}

const apps = new Map<string, Promise<GradioApp>>();

export function connectSpace(id: string, timeoutMs = 25000): Promise<GradioApp> {
  let app = apps.get(id);
  if (!app) {
    app = withTimeout(import('@gradio/client').then(({ Client }) => Client.connect(id) as unknown as Promise<GradioApp>), timeoutMs, 'connect');
    app.catch(() => apps.delete(id));
    apps.set(id, app);
  }
  return app;
}

export interface ImageResult { url: string; seed?: number; note?: string }

export async function generateImage(id: string, prompt: string, seed = 0): Promise<ImageResult> {
  const app = await connectSpace(id);
  const res = await withTimeout(app.predict('/generate', {
    prompt: prompt.slice(0, 600), size: '1024x1024', steps: 9, seed, translate_persian: true,
  }), 180000, 'generate');
  const file = res.data[0] as FileOut;
  if (!file?.url) throw new Error('no image returned');
  return { url: file.url, seed: typeof res.data[1] === 'number' ? res.data[1] : undefined, note: typeof res.data[2] === 'string' ? res.data[2] : undefined };
}

export interface ModelResult { url: string; info?: string }

/** image: a File the visitor picked, or the URL of the image the other panel just made. */
export async function imageTo3d(id: string, image: File | string): Promise<ModelResult> {
  const [{ handle_file }, app] = await Promise.all([import('@gradio/client'), connectSpace(id)]);
  const res = await withTimeout(app.predict('/image_to_3d', {
    image: handle_file(image), remove_background: true, foreground_ratio: 0.85, mc_resolution: 192,
  }), 240000, 'image_to_3d');
  const file = res.data[0] as FileOut;
  if (!file?.url) throw new Error('no model returned');
  return { url: file.url, info: typeof res.data[2] === 'string' ? res.data[2] : undefined };
}
