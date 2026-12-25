/**
 * SINA Game Library: manifest schema, licence/source policy, size budget, character actions,
 * catalog search and the /api/v1/game-library routes. docs/GAME_LIBRARY.md
 *
 * A live sample of Hugging Face URLs is checked only with GAME_LIBRARY_LIVE=1 (the
 * game-library workflow sets it) so the normal suite stays hermetic.
 */
jest.mock('../src/database/models', () => ({ Job: {}, Project: {}, User: {} }));
jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: { enqueueJob: jest.fn(), removeJob: jest.fn(), getStats: jest.fn(async () => ({})), getConnectionStatus: jest.fn(() => ({ mode: 'memory' })), close: jest.fn() },
}));

import { z } from 'zod';
import request from 'supertest';
import rawManifest from '../src/gameLibrary/manifest.json';
import {
  ALLOWED_LICENCES, CHARACTER_ACTIONS, CompactManifest, FONT_EXTRA_LICENCES, GAME_LIBRARY_CATEGORIES,
  describeForPrompt, expandManifest, fighterRoster, gameLibraryFacets, getGameLibrary, getGameLibraryItem,
  isGameLibraryEnabled, searchGameLibrary,
} from '../src/gameLibrary/catalog';
import { createApp } from '../src/app';

const manifest = rawManifest as unknown as CompactManifest;
const lib = getGameLibrary({} as NodeJS.ProcessEnv);
const HF_PREFIX = 'https://huggingface.co/datasets/';

const packSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  source: z.string().url().startsWith('https://'),
  author: z.string().min(2),
  licence: z.string(),
  licenceUrl: z.string().url(),
  tags: z.array(z.string()).optional(),
  note: z.string().optional(),
}).strict();

const recordSchema = z.object({
  i: z.string().regex(/^[a-z0-9-]*$/),
  f: z.string().regex(/^[a-z0-9-]+\.(glb|png|webp|jpg|hdr|ogg|ttf|woff2|xml|json)$/),
  b: z.number().int().positive(),
  n: z.string().optional(),
  t: z.array(z.string().min(1)).max(30).optional(),
  pv: z.string().optional(),
}).passthrough();

const collectionSchema = z.object({
  pack: z.string(),
  category: z.enum(GAME_LIBRARY_CATEGORIES),
  kind: z.enum(['model', 'texture', 'hdri', 'image', 'atlas', 'audio', 'font']),
  subcategory: z.string().min(1),
  dir: z.string().regex(/^[a-z0-9/-]+\/$/),
  format: z.string(),
  previewDir: z.string().regex(/^[a-z0-9/-]+\/$/).optional(),
  idPrefix: z.string().optional(),
  items: z.array(recordSchema).min(1),
}).strict();

const manifestSchema = z.object({
  schema: z.literal('sina-game-library/v1'),
  name: z.string(),
  version: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  baseUrl: z.string().startsWith(HF_PREFIX),
  hfRepo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  licencePolicy: z.string(),
  budget: z.object({ maxModelBytes: z.number(), maxFileBytes: z.number(), maxTotalBytes: z.number() }),
  itemCount: z.number().int().positive(),
  totalBytes: z.number().int().positive(),
  packs: z.record(z.string(), packSchema),
  collections: z.array(collectionSchema).min(1),
}).strict();

describe('game library manifest', () => {
  it('matches the compact schema', () => {
    const r = manifestSchema.safeParse(manifest);
    if (!r.success) throw new Error(JSON.stringify(r.error.issues.slice(0, 5)));
  });

  it('expands to unique items with absolute HF URLs and matches the declared counts', () => {
    expect(lib.items.length).toBe(manifest.itemCount);
    expect(lib.byId.size).toBe(lib.items.length);
    expect(lib.items.reduce((s, i) => s + i.bytes, 0)).toBe(manifest.totalBytes);
    for (const it of lib.items) {
      expect(it.id).toMatch(/^[a-z0-9][a-z0-9-]*$/);
      expect(it.url.startsWith(lib.baseUrl)).toBe(true);
      expect(it.url.startsWith(HF_PREFIX)).toBe(true);
      if (it.previewUrl) expect(it.previewUrl.startsWith(lib.baseUrl)).toBe(true);
      for (const u of Object.values(it.files || {})) expect(u.startsWith(lib.baseUrl)).toBe(true);
    }
  });

  it('gives every item a commercially usable licence and an https source', () => {
    for (const it of lib.items) {
      const allowed: readonly string[] = it.category === 'font' ? [...ALLOWED_LICENCES, ...FONT_EXTRA_LICENCES] : ALLOWED_LICENCES;
      expect({ id: it.id, ok: allowed.includes(it.licence) }).toEqual({ id: it.id, ok: true });
      expect(it.source).toMatch(/^https:\/\//);
      expect(it.licenceUrl).toMatch(/^https:\/\//);
      expect(it.author.length).toBeGreaterThan(1);
    }
    // CC0 is the default; only the Persian font is OFL.
    const nonCc0 = lib.items.filter((i) => i.licence !== 'CC0-1.0');
    expect(nonCc0.every((i) => i.category === 'font')).toBe(true);
  });

  it('keeps the size budget', () => {
    expect(lib.items.filter((i) => i.kind === 'model' && i.files?.meshopt).length).toBeGreaterThan(50);
    const { maxModelBytes, maxFileBytes, maxTotalBytes } = lib.budget;
    for (const it of lib.items) {
      if (it.kind === 'model') {
        expect({ id: it.id, ok: it.bytes <= maxModelBytes }).toEqual({ id: it.id, ok: true });
        if (it.files) {
          // the optional web sibling is meshopt-compressed and clearly smaller than the plain GLB
          expect(Object.keys(it.files)).toEqual(['meshopt']);
          expect(it.files.meshopt).toMatch(/\.meshopt\.glb$/);
          expect(it.meshoptBytes).toBeLessThan(it.bytes);
        }
        continue;
      }
      // multi-file items count all files; each single file stays under the file cap
      const perFile = it.files ? it.bytes / Object.keys(it.files).length : it.bytes;
      expect({ id: it.id, ok: perFile <= maxFileBytes }).toEqual({ id: it.id, ok: true });
    }
    expect(manifest.totalBytes).toBeLessThanOrEqual(maxTotalBytes);
  });

  it('covers every category the game builder needs', () => {
    const facets = gameLibraryFacets(lib);
    const counts = Object.fromEntries(facets.categories.map((c) => [c.category, c.count]));
    for (const c of GAME_LIBRARY_CATEGORIES) expect(counts[c]).toBeGreaterThan(0);
    expect(lib.items.some((i) => i.category === 'font' && i.rtl && (i.scripts || []).includes('persian'))).toBe(true);
    expect(lib.items.filter((i) => i.category === 'texture').every((i) => i.files?.albedo && i.files?.normal)).toBe(true);
  });

  it('only lists character actions that exist as clips, and has full fighters', () => {
    const chars = lib.items.filter((i) => i.category === 'character');
    expect(chars.length).toBeGreaterThan(20);
    for (const c of chars) {
      expect(c.animations && c.clips).toBeTruthy();
      for (const [action, clip] of Object.entries(c.animations!)) {
        expect((CHARACTER_ACTIONS as readonly string[]).includes(action)).toBe(true);
        expect(c.clips).toContain(clip);
      }
      expect(c.animations!.idle && c.animations!.walk && c.animations!.hit).toBeTruthy();
    }
    const full = fighterRoster(['idle', 'walk', 'run', 'jump', 'punch', 'kick', 'hit']);
    expect(full.length).toBeGreaterThanOrEqual(10);
    expect(full[0].rig).toBe('skinned');
  });
});

describe('game library catalog', () => {
  it('searches by category, tag, words, actions and size', () => {
    const cars = searchGameLibrary({ category: 'vehicle', q: 'police' }, lib);
    expect(cars.total).toBeGreaterThan(0);
    expect(cars.items.every((i) => i.category === 'vehicle')).toBe(true);
    const steps = searchGameLibrary({ category: 'sfx', tag: 'footstep' }, lib);
    expect(steps.total).toBeGreaterThan(5);
    const small = searchGameLibrary({ kind: 'model', maxBytes: 10_000, limit: 5 }, lib);
    expect(small.items.every((i) => i.bytes <= 10_000)).toBe(true);
    expect(small.limit).toBe(5);
    const kickers = searchGameLibrary({ actions: ['kick', 'punch'] }, lib);
    expect(kickers.items.every((i) => i.animations?.kick && i.animations?.punch)).toBe(true);
    expect(searchGameLibrary({ q: 'zzzz-no-such-thing' }, lib).total).toBe(0);
  });

  it('honours the flag and the base URL override', () => {
    expect(isGameLibraryEnabled({} as NodeJS.ProcessEnv)).toBe(true);
    expect(isGameLibraryEnabled({ GAME_LIBRARY_ENABLED: 'false' } as NodeJS.ProcessEnv)).toBe(false);
    const mirror = expandManifest(manifest, 'https://cdn.example.com/lib');
    expect(mirror.items[0].url.startsWith('https://cdn.example.com/lib/')).toBe(true);
  });

  it('describes items compactly for a builder prompt', () => {
    const text = describeForPrompt(fighterRoster().slice(0, 3));
    expect(text.split('\n')).toHaveLength(3);
    expect(text).toContain('actions:');
  });
});

describe('/api/v1/game-library', () => {
  const app = createApp();
  afterEach(() => { delete process.env.GAME_LIBRARY_ENABLED; });

  it('GET / filters by tag and category', async () => {
    const res = await request(app).get('/api/v1/game-library?category=character&tag=rigged&limit=3');
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBeGreaterThan(3);
    expect(res.body.data.items).toHaveLength(3);
    for (const it of res.body.data.items) {
      expect(it.category).toBe('character');
      expect(it.tags).toContain('rigged');
      expect(it.licence).toBe('CC0-1.0');
      expect(it.url).toMatch(/^https:\/\/huggingface\.co\/datasets\//);
    }
  });

  it('validates queries', async () => {
    expect((await request(app).get('/api/v1/game-library?category=weapons')).status).toBe(400);
    expect((await request(app).get('/api/v1/game-library?actions=fly')).status).toBe(400);
    expect((await request(app).get('/api/v1/game-library?limit=9999')).status).toBe(400);
    expect((await request(app).get('/api/v1/game-library/items/..%2Fetc')).status).toBe(400);
  });

  it('serves facets, packs, fighters and single items', async () => {
    const facets = await request(app).get('/api/v1/game-library/facets');
    expect(facets.status).toBe(200);
    expect(facets.body.data.total).toBe(manifest.itemCount);
    const packs = await request(app).get('/api/v1/game-library/packs');
    expect(packs.body.data.packs.every((p: { source: string }) => p.source.startsWith('https://'))).toBe(true);
    const fighters = await request(app).get('/api/v1/game-library/fighters?actions=punch,kick,hit,jump');
    expect(fighters.body.data.total).toBeGreaterThan(5);
    const id = fighters.body.data.items[0].id;
    const one = await request(app).get(`/api/v1/game-library/items/${id}`);
    expect(one.status).toBe(200);
    expect(one.body.data.id).toBe(id);
    expect((await request(app).get('/api/v1/game-library/items/no-such-item')).status).toBe(404);
  });

  it('is hidden when GAME_LIBRARY_ENABLED=false', async () => {
    process.env.GAME_LIBRARY_ENABLED = 'false';
    const res = await request(app).get('/api/v1/game-library');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('GAME_LIBRARY_DISABLED');
  });
});

const live = process.env.GAME_LIBRARY_LIVE === '1' ? describe : describe.skip;
live('game library live URLs (GAME_LIBRARY_LIVE=1)', () => {
  jest.setTimeout(120000);
  it('serves a sample of files from Hugging Face with the recorded size and CORS', async () => {
    const byCat = new Map<string, typeof lib.items>();
    for (const it of lib.items) byCat.set(it.category, [...(byCat.get(it.category) || []), it]);
    const sample = Array.from(byCat.values()).flatMap((list) => [list[0], list[Math.floor(list.length / 2)], list[list.length - 1]]);
    sample.push(...lib.items.filter((i) => i.files?.meshopt).slice(0, 2));
    const check = async (url: string, bytes?: number) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-15', Origin: 'https://example.com' }, redirect: 'follow' });
          if (res.status === 206 || res.status === 200) {
            expect(res.headers.get('access-control-allow-origin')).toBeTruthy();
            if (bytes && res.status === 206) {
              const total = Number((res.headers.get('content-range') || '').split('/')[1]);
              expect(total).toBe(bytes);
            }
            return;
          }
        } catch { /* retry */ }
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
      throw new Error(`unreachable: ${url}`);
    };
    for (const it of sample) {
      await check(it.url, it.files ? undefined : it.bytes);
      if (it.previewUrl) await check(it.previewUrl);
      if (it.files?.meshopt) await check(it.files.meshopt, it.meshoptBytes);
    }
    expect(getGameLibraryItem(sample[0].id)).toBeTruthy();
  });
});
