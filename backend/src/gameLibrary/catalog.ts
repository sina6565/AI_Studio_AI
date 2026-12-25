/**
 * SINA Game Library: a read-only catalog of commercially usable (CC0-1.0 only; fonts may also be SIL OFL-1.1)
 * game-building assets. Binaries live in the Hugging Face dataset named in manifest.json
 * (`hfRepo`, default 90nili/sina-game-library); this repo only keeps the manifest.
 *
 * The manifest is stored compactly (items grouped in collections that share pack, category,
 * kind, subcategory and folders). `expandManifest` turns it into full `GameLibraryItem`s with
 * absolute URLs, licence and source on every item. See docs/GAME_LIBRARY.md.
 *
 * Flag: GAME_LIBRARY_ENABLED (default true; the catalog is read-only and serves public URLs).
 * Optional GAME_LIBRARY_BASE_URL overrides the HF base URL (e.g. a mirror/CDN).
 */
import rawManifest from './manifest.json';

export const GAME_LIBRARY_CATEGORIES = [
  'character', 'prop', 'environment', 'vehicle', 'texture', 'hdri', 'sprite', 'ui', 'sfx', 'music', 'font',
] as const;
export type GameLibraryCategory = (typeof GAME_LIBRARY_CATEGORIES)[number];
export type GameLibraryKind = 'model' | 'texture' | 'hdri' | 'image' | 'atlas' | 'audio' | 'font';

/** Canonical character actions a game can ask for; values in `animations` are the clip names in the GLB. */
export const CHARACTER_ACTIONS = ['idle', 'walk', 'run', 'jump', 'punch', 'kick', 'hit', 'death', 'attack', 'shoot', 'crouch'] as const;
export type CharacterAction = (typeof CHARACTER_ACTIONS)[number];

/** Licence policy: CC0 only (no attribution or share-alike strings attached); fonts may also be OFL-1.1. */
export const ALLOWED_LICENCES = ['CC0-1.0'] as const;
export const FONT_EXTRA_LICENCES = ['OFL-1.1'] as const;

export interface GameLibraryPack {
  id: string;
  name: string;
  source: string;
  author: string;
  licence: string;
  licenceUrl: string;
  tags?: string[];
  note?: string;
}

export interface GameLibraryItem {
  id: string;
  name: string;
  kind: GameLibraryKind;
  category: GameLibraryCategory;
  subcategory: string;
  pack: string;
  tags: string[];
  licence: string;
  licenceUrl: string;
  source: string;
  author: string;
  /** Path inside the HF dataset. */
  file: string;
  /** Absolute download URL (public, CORS-enabled). */
  url: string;
  format: string;
  bytes: number;
  preview?: string;
  previewUrl?: string;
  /** Multi-file assets (PBR maps, HDRI resolutions, a model's `meshopt` web sibling): role -> absolute URL. */
  files?: Record<string, string>;
  /** Models: size of the meshopt sibling when there is one. */
  meshoptBytes?: number;
  /** Characters: canonical action -> clip name inside the GLB. */
  animations?: Partial<Record<CharacterAction, string>>;
  /** Characters: every clip in the GLB. */
  clips?: string[];
  rig?: 'skinned' | 'node-hierarchy';
  loop?: boolean;
  resolution?: number;
  scripts?: string[];
  rtl?: boolean;
}

interface CompactRecord {
  i: string; f: string; b: number; n?: string; t?: string[]; pv?: string;
  files?: Record<string, string>; [extra: string]: unknown;
}
interface CompactCollection {
  pack: string; category: string; kind: string; subcategory: string; dir: string; format: string;
  previewDir?: string; idPrefix?: string; items: CompactRecord[];
}
export interface CompactManifest {
  schema: string; name: string; version: string; baseUrl: string; hfRepo: string; licencePolicy: string;
  budget: { maxModelBytes: number; maxFileBytes: number; maxTotalBytes: number };
  itemCount: number; totalBytes: number;
  packs: Record<string, GameLibraryPack>;
  collections: CompactCollection[];
}

export interface GameLibrary {
  schema: string;
  version: string;
  baseUrl: string;
  hfRepo: string;
  licencePolicy: string;
  budget: CompactManifest['budget'];
  packs: Record<string, GameLibraryPack>;
  items: GameLibraryItem[];
  byId: Map<string, GameLibraryItem>;
}

const RESERVED = new Set(['i', 'f', 'b', 'n', 't', 'pv', 'files']);

function stem(file: string): string {
  const base = file.slice(file.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

export function expandManifest(m: CompactManifest, baseUrlOverride?: string): GameLibrary {
  const baseUrl = (baseUrlOverride || m.baseUrl).replace(/\/?$/, '/');
  const items: GameLibraryItem[] = [];
  for (const c of m.collections) {
    const pack = m.packs[c.pack];
    if (!pack) throw new Error(`game library: unknown pack ${c.pack}`);
    for (const r of c.items) {
      const file = c.dir + r.f;
      const item: GameLibraryItem = {
        id: (c.idPrefix || '') + r.i,
        name: r.n ?? r.i.replace(/-/g, ' '),
        kind: c.kind as GameLibraryKind,
        category: c.category as GameLibraryCategory,
        subcategory: c.subcategory,
        pack: c.pack,
        tags: Array.from(new Set([...(r.t || []), ...(pack.tags || [])])).sort(),
        licence: pack.licence,
        licenceUrl: pack.licenceUrl,
        source: (typeof r.source === 'string' && r.source) || pack.source,
        author: (typeof r.author === 'string' && r.author) || pack.author,
        file,
        url: baseUrl + file,
        format: c.format || file.slice(file.lastIndexOf('.') + 1),
        bytes: r.b,
      };
      const preview = c.previewDir ? c.previewDir + (r.pv || `${stem(r.f)}.webp`) : (c.kind === 'image' ? file : undefined);
      if (preview) { item.preview = preview; item.previewUrl = baseUrl + preview; }
      if (r.files) item.files = Object.fromEntries(Object.entries(r.files).map(([k, v]) => [k, baseUrl + v]));
      for (const [k, v] of Object.entries(r)) {
        if (!RESERVED.has(k) && k !== 'source' && k !== 'author') (item as unknown as Record<string, unknown>)[k] = v;
      }
      items.push(item);
    }
  }
  return {
    schema: m.schema, version: m.version, baseUrl, hfRepo: m.hfRepo, licencePolicy: m.licencePolicy, budget: m.budget,
    packs: m.packs, items, byId: new Map(items.map((i) => [i.id, i])),
  };
}

let cached: GameLibrary | null = null;
let cachedBase: string | undefined;

/** The expanded library (memoized). */
export function getGameLibrary(env: NodeJS.ProcessEnv = process.env): GameLibrary {
  const base = env.GAME_LIBRARY_BASE_URL || undefined;
  if (!cached || cachedBase !== base) {
    cached = expandManifest(rawManifest as unknown as CompactManifest, base);
    cachedBase = base;
  }
  return cached;
}

export function isGameLibraryEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return String(env.GAME_LIBRARY_ENABLED ?? 'true').toLowerCase() !== 'false';
}

export interface GameLibraryQuery {
  /** Free text: matched against id, name, tags, pack and subcategory (all words must match). */
  q?: string;
  /** One or more tags (comma separated or array); every tag must be present. */
  tag?: string | string[];
  category?: GameLibraryCategory | string;
  kind?: GameLibraryKind | string;
  pack?: string;
  /** Characters only: every listed action must have a clip (e.g. ['punch','kick','hit']). */
  actions?: CharacterAction[] | string[];
  /** Upper bound in bytes. */
  maxBytes?: number;
  limit?: number;
  offset?: number;
}

export interface GameLibrarySearchResult {
  total: number;
  limit: number;
  offset: number;
  items: GameLibraryItem[];
}

const norm = (s: string): string => s.toLowerCase().trim();
const listOf = (v?: string | string[]): string[] => (Array.isArray(v) ? v : (v || '').split(',')).map(norm).filter(Boolean);

export function searchGameLibrary(query: GameLibraryQuery = {}, lib: GameLibrary = getGameLibrary()): GameLibrarySearchResult {
  const tags = listOf(query.tag);
  const words = listOf((query.q || '').replace(/\s+/g, ','));
  const actions = listOf(query.actions as string[] | undefined);
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 500);
  const offset = Math.max(Number(query.offset) || 0, 0);
  const matches = lib.items.filter((it) => {
    if (query.category && it.category !== norm(query.category)) return false;
    if (query.kind && it.kind !== norm(query.kind)) return false;
    if (query.pack && it.pack !== norm(query.pack)) return false;
    if (query.maxBytes && it.bytes > query.maxBytes) return false;
    if (tags.length && !tags.every((t) => it.tags.includes(t))) return false;
    if (actions.length && !actions.every((a) => it.animations && (it.animations as Record<string, string>)[a])) return false;
    if (words.length) {
      const hay = `${it.id} ${it.name} ${it.tags.join(' ')} ${it.pack} ${it.subcategory}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  return { total: matches.length, limit, offset, items: matches.slice(offset, offset + limit) };
}

export function getGameLibraryItem(id: string, lib: GameLibrary = getGameLibrary()): GameLibraryItem | undefined {
  return lib.byId.get(id);
}

export interface GameLibraryFacets {
  total: number;
  totalBytes: number;
  categories: Array<{ category: string; count: number; bytes: number }>;
  topTags: Array<{ tag: string; count: number }>;
}

export function gameLibraryFacets(lib: GameLibrary = getGameLibrary()): GameLibraryFacets {
  const cats = new Map<string, { count: number; bytes: number }>();
  const tagCount = new Map<string, number>();
  let totalBytes = 0;
  for (const it of lib.items) {
    const c = cats.get(it.category) || { count: 0, bytes: 0 };
    c.count++; c.bytes += it.bytes; cats.set(it.category, c); totalBytes += it.bytes;
    for (const t of it.tags) tagCount.set(t, (tagCount.get(t) || 0) + 1);
  }
  return {
    total: lib.items.length,
    totalBytes,
    categories: GAME_LIBRARY_CATEGORIES.filter((c) => cats.has(c)).map((c) => ({ category: c, ...cats.get(c)! })),
    topTags: Array.from(tagCount.entries()).sort((a, b) => b[1] - a[1]).slice(0, 80).map(([tag, count]) => ({ tag, count })),
  };
}

/**
 * Fighters for a 3D fight game: rigged characters that have every requested action
 * (default idle, walk, punch, kick, hit). Skinned rigs first.
 */
export function fighterRoster(actions: CharacterAction[] = ['idle', 'walk', 'punch', 'kick', 'hit'], lib: GameLibrary = getGameLibrary()): GameLibraryItem[] {
  return searchGameLibrary({ category: 'character', actions, limit: 500 }, lib).items
    .sort((a, b) => Number(b.rig === 'skinned') - Number(a.rig === 'skinned') || a.bytes - b.bytes);
}

/** Builder-facing summary: one line per item, small enough for an LLM prompt. */
export function describeForPrompt(items: GameLibraryItem[]): string {
  return items.map((i) => `${i.id} | ${i.category}/${i.subcategory} | ${i.tags.slice(0, 8).join(',')}${i.animations ? ` | actions: ${Object.keys(i.animations).join(',')}` : ''}`).join('\n');
}
