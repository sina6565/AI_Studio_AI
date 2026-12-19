/**
 * Pro 3D look (no Godot needed): the CC0 asset library catalog and its licences, the
 * asset3d_place tool contract, the plan's `look` (catalog ids only), look resolution,
 * the vetted pro_* templates and the protected res://assets3d/ folder.
 * The real-Godot build + export + restore of pro games is in game-3d-pro-godot.integration.test.ts.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { LIBRARY3D, LIBRARY3D_IDS, ASSET3D_SLOTS, ASSET3D_SLOT_NAMES, LIBRARY3D_SHA256, idsOfKind, slotFiles } from '../src/engine/catalog/library3d';
import { toolSchemas, VETTED_SCRIPT_IDS } from '../src/engine/types';
import { ALLOWED_NODE_TYPES } from '../src/engine/catalog/nodeTypes';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import { isAllowedSetting } from '../src/engine/adapters/godot/projectFile';
import { ProjectWorkspace } from '../src/engine/workspace/ProjectWorkspace';
import { gamePlanSchema, heuristicPlan, planSystemPrompt } from '../src/game/godot/gamePlan';
import { PROP_HEIGHT, propHeight, resolveLook } from '../src/game/godot/look3d';
import { genreDefinition } from '../src/game/godot/genres/registry';
import { PRO3D_GENRES } from '../src/game/godot/GodotGameBuilder';

const RUNNER = path.resolve(__dirname, '../../tools/godot-engine-runner');
const LIB = path.join(RUNNER, 'assets/library3d');
const manifest = JSON.parse(fs.readFileSync(path.join(LIB, 'manifest.json'), 'utf8'));
const sha = (file: string): string => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const ALLOWED_SOURCES = [/^https:\/\/kenney\.nl\/assets\/[a-z0-9-]+$/, /^https:\/\/polyhaven\.com\/a\/[a-z0-9_]+$/, /^https:\/\/ambientcg\.com\/a\/[A-Za-z0-9]+$/];

describe('CC0 3D asset library (catalog + licences)', () => {
  it('manifest.json and the generated TypeScript catalog list the same assets, kinds and file hashes', () => {
    expect(manifest.policy).toBe('CC0-1.0 only');
    expect(manifest.assets.map((a: any) => a.id)).toEqual([...LIBRARY3D_IDS]);
    for (const a of manifest.assets) {
      expect(LIBRARY3D[a.id as keyof typeof LIBRARY3D]).toMatchObject({ id: a.id, kind: a.kind, license: 'CC0-1.0', source: a.source });
      expect(LIBRARY3D[a.id as keyof typeof LIBRARY3D].files).toEqual(a.files);
    }
  });

  it('every asset is CC0-1.0 from an allowed source, with its licence text shipped next to it', () => {
    for (const a of manifest.assets) {
      expect(a.license).toBe('CC0-1.0');
      expect(a.licenseUrl).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
      expect(ALLOWED_SOURCES.some((re) => re.test(a.source))).toBe(true);
      expect(typeof a.author).toBe('string');
      const licence = fs.readFileSync(path.join(LIB, a.licenseFile), 'utf8');
      expect(licence).toMatch(/CC0|Creative Commons Zero/);
      expect(licence).not.toMatch(/NonCommercial|CC-BY-NC|GNU General Public|GPL/i);
      if (a.source.startsWith('https://kenney.nl/')) expect(a.sourceArchiveSha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('every shipped file exists and matches its pinned SHA-256; the library stays small', () => {
    let total = 0;
    for (const id of LIBRARY3D_IDS) {
      for (const f of LIBRARY3D[id].files) {
        const abs = path.join(LIB, f.path);
        expect(fs.existsSync(abs)).toBe(true);
        expect(sha(abs)).toBe(f.sha256);
        expect(fs.statSync(abs).size).toBe(f.bytes);
        total += f.bytes;
      }
    }
    expect(total).toBeLessThan(40 * 1024 * 1024);
    // No stray files: everything under library3d/ is either a catalog file, the manifest or a licence text.
    const listed = new Set(LIBRARY3D_IDS.flatMap((id) => LIBRARY3D[id].files.map((f) => f.path)));
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.relative(LIB, path.join(dir, e.name))]));
    for (const rel of walk(LIB)) expect(listed.has(rel) || rel === 'manifest.json' || rel === 'README.md' || rel.startsWith('LICENSES/')).toBe(true);
  });

  it('models are self-contained .glb files (no external URIs); characters carry the animations the hero uses', () => {
    for (const id of LIBRARY3D_IDS.filter((i) => !['sky', 'texture', 'sfx'].includes(LIBRARY3D[i].kind))) {
      const buf = fs.readFileSync(path.join(LIB, LIBRARY3D[id].files[0].path));
      expect(buf.readUInt32LE(0)).toBe(0x46546c67);
      const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
      for (const img of json.images || []) expect(img.uri).toBeUndefined();
      for (const b of json.buffers || []) expect(b.uri).toBeUndefined();
      if (LIBRARY3D[id].kind === 'character') {
        const names = (json.animations || []).map((a: any) => a.name);
        for (const name of Object.values(LIBRARY3D[id].anims || {})) expect(names).toContain(name);
      }
    }
    expect(idsOfKind('character').length).toBeGreaterThanOrEqual(3);
    for (const kind of ['sky', 'texture', 'pickup', 'obstacle', 'prop', 'sfx'] as const) expect(idsOfKind(kind).length).toBeGreaterThanOrEqual(3);
  });
});

describe('engine.asset3d_place contract', () => {
  const schema = toolSchemas['engine.asset3d_place'];
  it('accepts a catalog id in a slot of its kind and rejects anything else', () => {
    expect(schema.safeParse({ projectId: 'p1', asset: 'char_oobi', slot: 'hero' }).success).toBe(true);
    expect(schema.safeParse({ projectId: 'p1', asset: 'sky_day', slot: 'sky' }).success).toBe(true);
    expect(schema.safeParse({ projectId: 'p1', asset: 'crate', slot: 'hero' }).success).toBe(false);
    expect(schema.safeParse({ projectId: 'p1', asset: 'https://evil.example/model.glb', slot: 'hero' }).success).toBe(false);
    expect(schema.safeParse({ projectId: 'p1', asset: '../../etc/passwd', slot: 'prop_a' }).success).toBe(false);
    expect(schema.safeParse({ projectId: 'p1', asset: 'crate', slot: 'res://x.glb' }).success).toBe(false);
  });

  it('maps each asset to fixed slot file names under res://assets3d/', () => {
    expect(slotFiles(LIBRARY3D.tex_grass, 'ground').map((f) => f.res)).toEqual(['res://assets3d/ground_albedo.jpg', 'res://assets3d/ground_normal.jpg', 'res://assets3d/ground_rough.jpg']);
    expect(slotFiles(LIBRARY3D.sky_dusk, 'sky').map((f) => f.res)).toEqual(['res://assets3d/sky.jpg']);
    expect(slotFiles(LIBRARY3D.char_ooli, 'hero').map((f) => f.res)).toEqual(['res://assets3d/hero.glb']);
    expect(slotFiles(LIBRARY3D.sfx_hit, 'sfx_hit').map((f) => f.res)).toEqual(['res://assets3d/sfx_hit.ogg']);
    for (const slot of ASSET3D_SLOT_NAMES) expect(idsOfKind(ASSET3D_SLOTS[slot]).length).toBeGreaterThan(0);
    expect(LIBRARY3D_SHA256.size).toBeGreaterThan(50);
  });

  it('res://assets3d/ is protected from ordinary (agent) writes', () => {
    const ws = new ProjectWorkspace(fs.mkdtempSync(path.join(os.tmpdir(), 'sina-3dpro-')), 'u1', 'p1');
    expect(() => ws.resolveWritable('res://assets3d/hero.json')).toThrow(/protected/i);
    expect(() => ws.resolveWritable('res://scenes/ok.tscn')).not.toThrow();
  });
});

describe('plan look (catalog ids only) and look resolution', () => {
  const base = heuristicPlan('collect 8 stars in a 3D space arena');
  it('accepts catalog ids of the right kind and rejects URLs, paths, unknown ids and wrong kinds', () => {
    expect(gamePlanSchema.safeParse({ ...base, look: { sky: 'sky_dusk', hero: 'char_oozi', props: ['tree', 'bush'] } }).success).toBe(true);
    expect(gamePlanSchema.safeParse({ ...base, look: { style: 'classic' } }).success).toBe(true);
    expect(gamePlanSchema.safeParse({ ...base, look: { hero: 'https://x.example/hero.glb' } }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, look: { sky: 'res://assets3d/sky.jpg' } }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, look: { hero: 'crate' } }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, look: { props: ['char_oobi'] } }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, look: { sky: 'sky_day', extra: 1 } }).success).toBe(false);
  });

  it('fills a complete look from the theme, keeps the plan\'s own picks, and is deterministic per seed', () => {
    const a = resolveLook(undefined, 'a 3D forest adventure', 'job1:Forest');
    expect(a).toMatchObject({ style: 'pro', sky: 'sky_day', ground: 'tex_grass' });
    expect(a.obstacles).toHaveLength(3);
    expect(a.props).toHaveLength(4);
    expect(resolveLook(undefined, 'a 3D forest adventure', 'job1:Forest:repair1')).toEqual(a);
    const b = resolveLook({ style: 'pro', sky: 'sky_night', hero: 'char_oodi', props: ['cactus'] }, 'a 3D forest adventure', 'job1:Forest');
    expect(b).toMatchObject({ sky: 'sky_night', hero: 'char_oodi' });
    expect(b.props[0]).toBe('cactus');
    for (const id of [...a.obstacles, ...a.props, a.sky, a.ground, a.wall, a.hero, a.pickup]) expect(LIBRARY3D_IDS).toContain(id);
    expect(resolveLook(undefined, 'a space arena', 's').sky).toBe('sky_night');
    for (const id of idsOfKind('prop')) expect(PROP_HEIGHT[id]).toBeDefined();
    expect(propHeight('chest', 1)).toBeLessThan(propHeight('tree', 0));
  });

  it('the model is offered the look menu (ids only) and only the 3D genres use it', () => {
    const prompt = planSystemPrompt();
    expect(prompt).toContain('"look"');
    expect(prompt).toContain('char_oobi');
    expect(prompt).not.toMatch(/https?:\/\/[^ ]*\.(glb|jpg|ogg)/);
    expect([...PRO3D_GENRES].sort()).toEqual(['arena3d', 'runner3d']);
  });
});

describe('vetted pro_* templates and allowlists', () => {
  it('are vetted script ids, used by the 3D genres, and pass the model-script policy lint', () => {
    for (const id of ['pro_world_3d', 'pro_model_3d', 'pro_fx_3d'] as const) {
      expect(VETTED_SCRIPT_IDS).toContain(id);
      expect(genreDefinition('arena3d').templates).toContain(id);
      expect(genreDefinition('runner3d').templates).toContain(id);
      const source = fs.readFileSync(path.join(RUNNER, 'vetted', `${id}.gd`), 'utf8');
      expect(lintGdScript(source, `res://scripts/${id}.gd`)).toEqual([]);
      // Runtime loading only from the fixed library slots (literal res://assets3d/ paths), never the network.
      for (const m of source.matchAll(/"(res:\/\/[^"]+)"/g)) expect(m[1]).toMatch(/^res:\/\/assets3d\/[a-z_]+\.(glb|jpg|ogg)$/);
      expect(source).not.toMatch(/HTTPRequest|JavaScriptBridge|OS\.execute/);
    }
  });

  it('needs no new node types (particles, animation players and environments are built by vetted scripts at runtime)', () => {
    expect(ALLOWED_NODE_TYPES).not.toContain('CPUParticles3D');
    expect(ALLOWED_NODE_TYPES).toContain('WorldEnvironment');
    expect(isAllowedSetting('rendering/anti_aliasing/quality/msaa_3d')).toBe(true);
    expect(isAllowedSetting('rendering/lights_and_shadows/directional_shadow/size')).toBe(true);
    expect(isAllowedSetting('rendering/renderer/rendering_method')).toBe(false);
    expect(process.env.GODOT_ALLOW_MODEL_SCRIPTS === 'true').toBe(false);
  });
});
