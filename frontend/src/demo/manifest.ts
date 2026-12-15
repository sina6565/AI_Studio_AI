/**
 * Types + helpers for the public demo's build-time content
 * (written by tools/demo/build-demo-content.js into <base>/demo/manifest.json).
 * Every output in it was produced by SINA's own CPU pipeline at build time.
 */

export type DemoLang = 'en' | 'fa';

export interface DemoFile { path: string; bytes: number; sha256?: string }

export interface DemoMusic extends DemoFile {
  prompt: string; duration: number; mood: string; bpm: number; seed: string; provider: string; license: string; ms: number;
}
export interface DemoSfx extends DemoFile { prompt: string; kind: string; duration: number }
export interface DemoModel extends DemoFile {
  prompt: string; provider: string; mode?: string; kind: string | null; triangles: number;
  sizeM?: [number, number, number] | null; license: string; ms: number;
}
export type DemoVoice =
  | (DemoFile & { available: true; text: string; provider: string; voice: string; license: string; ms: number })
  | { available: false; reason: string };
export interface DemoSite extends DemoFile { generator: string; engine: string }
export interface DemoGame extends DemoFile {
  prompt: string; genre: string; title?: string; engine?: string; selfTest: boolean; soakClean: boolean; buildScore?: number; ms: number;
}

export interface DemoPreset {
  id: string;
  /** Short chip label; older manifests may not have it. */
  label?: Record<DemoLang, string>;
  prompt: Record<DemoLang, string>;
  outputs: {
    audio: { music: DemoMusic; sfx: DemoSfx[] };
    model: DemoModel;
    voice: DemoVoice;
    site?: Record<DemoLang, DemoSite>;
    game?: Partial<Record<DemoLang, DemoGame>>;
  };
  plan: { genre: string | null; musicMood: string; bpm: number; modelKind: string | null };
}

export interface DemoManifest {
  generatedAt: string;
  commit: string | null;
  presets: DemoPreset[];
  engine: { path: string; files: string[]; template: string } | null;
}

/** Base URL of the demo content folder (Vite's BASE_URL + "demo/"). */
export function demoContentBase(baseUrl: string): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}demo/`;
}

/** A manifest-relative path as a URL; refuses anything that could leave the content folder. */
export function contentUrl(base: string, rel: string): string {
  if (!rel || rel.startsWith('/') || rel.includes('..') || /^[a-z]+:/i.test(rel)) {
    throw new Error(`unsafe demo path: ${rel}`);
  }
  return `${base}${rel}`;
}

/** Light structural check, so a broken or partial build shows an honest error instead of a crash. */
export function isDemoManifest(value: unknown): value is DemoManifest {
  if (!value || typeof value !== 'object') return false;
  const m = value as Partial<DemoManifest>;
  return Array.isArray(m.presets) && m.presets.every((p) =>
    !!p && typeof p.id === 'string' && !!p.prompt && typeof p.prompt.en === 'string' && typeof p.prompt.fa === 'string'
    && !!p.outputs && !!p.outputs.audio && !!p.outputs.audio.music && !!p.outputs.model);
}

/** The game build for a language, falling back to the other language when only one exists. */
export function gameFor(preset: DemoPreset, lang: DemoLang): DemoGame | null {
  const games = preset.outputs.game;
  if (!games) return null;
  return games[lang] || games[lang === 'fa' ? 'en' : 'fa'] || null;
}

/** The chip label for a preset: its short label, or the prompt up to the first colon. */
export function presetLabel(preset: DemoPreset, lang: DemoLang): string {
  return preset.label?.[lang] || preset.prompt[lang].split(/[:：]/)[0].trim();
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Western digits → Persian digits for the RTL UI. */
export function localizeDigits(text: string | number, lang: DemoLang): string {
  const s = String(text);
  return lang === 'fa' ? s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) : s;
}

export async function loadDemoManifest(base: string, fetcher: typeof fetch = fetch): Promise<DemoManifest> {
  const res = await fetcher(contentUrl(base, 'manifest.json'), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`demo manifest HTTP ${res.status}`);
  const json: unknown = await res.json();
  if (!isDemoManifest(json)) throw new Error('demo manifest has an unexpected shape');
  return json;
}
