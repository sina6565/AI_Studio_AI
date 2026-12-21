import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/cosmos.en.json';
import fa from '../i18n/locales/cosmos.fa.json';
import studioEn from '../i18n/locales/studio.en.json';
import studioFa from '../i18n/locales/studio.fa.json';
import {
  COSMOS_LAP_SECONDS, diveKey, diveTarget, magnet, motionTier, orbitPose, parallax, returnKey,
} from './cosmosMotion';
import { COSMOS_KEYS, COSMOS_WORLDS, isCosmosKey, neighbour, worldPath } from './cosmosWorlds';
import {
  buildTimeline, cameraAt, fileExtension, frameAt, moveShot, pickRecorderType, titleAlpha,
} from './animatic';
import { GROUND, RUN_SECONDS, jump, newRun, onGround, step } from './demos/runnerLogic';
import { founderMedia } from './founder';
import { viewForDrag } from './demos/CharacterTurn';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC = join(__dirname, '../../public');

function keys(o: unknown, prefix = ''): string[] {
  if (Array.isArray(o)) return [`${prefix}[${o.length}]`, ...o.flatMap((v, i) => keys(v, `${prefix}[${i}]`))];
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
  return [prefix];
}
const strings = (o: unknown): string[] => (typeof o === 'string' ? [o] : Array.isArray(o) ? o.flatMap(strings) : o && typeof o === 'object' ? Object.values(o).flatMap(strings) : []);

describe('cosmos worlds', () => {
  it('has seven worlds with real art on disk and a studio route each', () => {
    expect(COSMOS_KEYS).toEqual(['game', 'web', 'video', 'audio', 'character', 'threeD', 'image']);
    for (const w of COSMOS_WORLDS) {
      for (const f of [w.planet, w.planetSmall, w.scene, w.sceneTall]) expect(existsSync(join(PUBLIC, f)), f).toBe(true);
      expect(w.studio.startsWith('/')).toBe(true);
      expect(existsSync(join(PUBLIC, 'sfx', `${w.music}.mp3`))).toBe(true);
    }
    expect(isCosmosKey('video')).toBe(true);
    expect(isCosmosKey('nope')).toBe(false);
    expect(neighbour('image', 1).key).toBe('game');
    expect(neighbour('game', -1).key).toBe('image');
    expect(worldPath('threeD')).toBe('/world/threeD');
  });
});

describe('orbit + dive maths', () => {
  it('turns one lap per COSMOS_LAP_SECONDS, mirrors for RTL, and puts the near side in front', () => {
    const a = orbitPose(0, 7, 0, 400);
    const b = orbitPose(0, 7, COSMOS_LAP_SECONDS, 400);
    expect(b.x).toBeCloseTo(a.x, 5);
    expect(b.y).toBeCloseTo(a.y, 5);
    expect(orbitPose(0, 7, 3, 400, { rtl: true }).x).toBeCloseTo(-orbitPose(0, 7, -3, 400).x, 5);
    for (let i = 0; i < 7; i += 1) {
      const p = orbitPose(i, 7, 11, 400);
      expect(p.scale).toBeGreaterThanOrEqual(0.5);
      expect(p.scale).toBeLessThanOrEqual(1);
      expect(p.z).toBe(p.depth < 0 ? 1 : 4);
      if (p.depth >= -0.15) expect(p.blur).toBe(0); else expect(p.blur).toBeGreaterThan(0);
    }
  });

  it('a lap is clearly faster than the old 90 s home orbit, still slow enough to read', () => {
    expect(COSMOS_LAP_SECONDS).toBeLessThan(60);
    expect(COSMOS_LAP_SECONDS).toBeGreaterThanOrEqual(30);
  });

  it('dives the planet to the centre and covers the whole viewport', () => {
    const t = diveTarget({ left: 100, top: 100, width: 100, height: 100 }, 1440, 900);
    expect(t.dx).toBe(720 - 150);
    expect(t.dy).toBe(450 - 150);
    expect(100 * t.scale).toBeGreaterThan(Math.hypot(1440, 900));
  });

  it('reads router state safely', () => {
    expect(diveKey({ cosmosDive: 'audio' })).toBe('audio');
    expect(diveKey({ cosmosDive: 'x' })).toBeNull();
    expect(diveKey(null)).toBeNull();
    expect(returnKey({ cosmosReturn: 'web' })).toBe('web');
    expect(returnKey('web')).toBeNull();
  });

  it('caps parallax and magnet, and picks a motion tier', () => {
    expect(parallax(5, -5, 1, 20)).toEqual({ x: -20, y: 20 });
    expect(magnet(1000, 0, 100, 40, 10)).toEqual({ x: 10, y: 0 });
    expect(motionTier({ reduced: true })).toBe('off');
    expect(motionTier({ reduced: false, cores: 4 })).toBe('lite');
    expect(motionTier({ reduced: false, narrow: true })).toBe('lite');
    expect(motionTier({ reduced: false, cores: 8, memory: 8 })).toBe('full');
  });
});

describe('animatic timeline', () => {
  it('lasts exactly the chosen length and overlaps neighbouring shots', () => {
    for (const total of [8, 12, 16]) {
      const tl = buildTimeline(4, total);
      expect(tl).toHaveLength(4);
      expect(tl[0].start).toBe(0);
      expect(tl[3].end).toBeCloseTo(total, 5);
      for (let i = 1; i < 4; i += 1) expect(tl[i].start).toBeLessThan(tl[i - 1].end);
      expect(new Set(tl.map((s) => s.move)).size).toBe(4);
    }
    expect(buildTimeline(0, 10)).toEqual([]);
  });

  it('crosses over between shots and clamps outside the cut', () => {
    const tl = buildTimeline(4, 12);
    const mid = (tl[1].start + tl[0].end) / 2;
    const f = frameAt(mid, tl);
    expect(f.a).toBe(0);
    expect(f.b).toBe(1);
    expect(f.mix).toBeGreaterThan(0.3);
    expect(f.mix).toBeLessThan(0.7);
    expect(frameAt(-1, tl).a).toBe(0);
    expect(frameAt(999, tl).a).toBe(3);
  });

  it('keeps the frame covered and fades titles in and out', () => {
    for (const m of ['push', 'pull', 'panL', 'panR'] as const) {
      for (const p of [0, 0.5, 1]) expect(cameraAt(m, p).scale).toBeGreaterThanOrEqual(1);
    }
    expect(titleAlpha(0.05)).toBe(0);
    expect(titleAlpha(0.5)).toBe(1);
    expect(titleAlpha(0.95)).toBe(0);
  });

  it('chooses a recordable format and reorders shots', () => {
    expect(pickRecorderType((t) => t === 'video/webm')).toBe('video/webm');
    expect(pickRecorderType((t) => t.startsWith('video/mp4'))).toBe('video/mp4;codecs=avc1,mp4a');
    expect(pickRecorderType(() => false)).toBeNull();
    expect(pickRecorderType(() => { throw new Error('x'); })).toBeNull();
    expect(fileExtension('video/mp4')).toBe('mp4');
    expect(fileExtension('video/webm;codecs=vp9')).toBe('webm');
    expect(moveShot(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveShot(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});

describe('mini runner', () => {
  it('jumps only from the ground, lands again and ends after ten seconds', () => {
    let s = newRun(3);
    expect(onGround(s)).toBe(true);
    s = jump(s);
    expect(s.vy).toBeLessThan(0);
    expect(jump(step(s, 0.05)).vy).toBe(step(s, 0.05).vy);
    for (let i = 0; i < 60; i += 1) s = step(s, 1 / 60);
    for (let i = 0; i < 60; i += 1) s = step(s, 1 / 60);
    expect(s.y).toBeCloseTo(GROUND, 5);
    let r = newRun(11);
    // Jump over everything: the run survives to the end or crashes, never runs past RUN_SECONDS.
    for (let i = 0; i < 60 * 12 && !r.over; i += 1) r = step(onGround(r) ? jump(r) : r, 1 / 60);
    expect(r.over).toBe(true);
    expect(r.t).toBeLessThanOrEqual(RUN_SECONDS + 1 / 60);
  });

  it('is deterministic for a seed', () => {
    const run = (seed: number) => { let s = newRun(seed); for (let i = 0; i < 300; i += 1) s = step(s, 1 / 60); return s.things.map((t) => `${t.kind}${t.x.toFixed(3)}`).join(); };
    expect(run(42)).toBe(run(42));
  });
});

describe('character turntable', () => {
  it('wraps the eight views both ways', () => {
    expect(viewForDrag(0, 0)).toBe(0);
    expect(viewForDrag(0, -40)).toBe(1);
    expect(viewForDrag(0, 40)).toBe(7);
    expect(viewForDrag(3, -400)).toBe(5);
  });
});

describe('founder media', () => {
  it('requests no file until one is dropped in public/brand/founder', () => {
    const m = founderMedia();
    expect(m.portrait === null || m.portrait === '/brand/founder/founder.jpg').toBe(true);
    expect(m.video === null || m.video === '/brand/founder/founder-talking.mp4').toBe(true);
    expect(m.portrait !== null).toBe(existsSync(join(PUBLIC, 'brand/founder/founder.jpg')));
    expect(m.video !== null).toBe(existsSync(join(PUBLIC, 'brand/founder/founder-talking.mp4')));
  });
});

describe('cosmos copy', () => {
  it('has the same keys in English and Persian, and Persian is really Persian', () => {
    expect(keys(fa)).toEqual(keys(en));
    const faWorlds = fa.cosmos.worlds;
    for (const k of COSMOS_KEYS) expect(faWorlds[k].headline).toMatch(/[\u0600-\u06FF]/);
  });

  it('never names models, providers, hardware or internals, and never says "soon"', () => {
    const banned = /\b(GPU|CPU|TripoSR|UniRig|LTX|Wan|Piper|Z-Image|Gemini|OpenAI|Hugging ?Face|ZeroGPU|Stable Diffusion|FLUX|Llama|Qwen|Godot|Blender|server|coming soon)\b|به‌زودی|جی‌پی‌یو|سرور/i;
    const all = [...strings(en), ...strings(fa)];
    expect(all.filter((s) => banned.test(s))).toEqual([]);
    // The world studios' provider notices follow the same rule.
    const provider = [...strings(studioEn.worldStudio.provider), ...strings(studioFa.worldStudio.provider)];
    expect(provider.filter((s) => /\b(GPU|TripoSR|UniRig|LTX|Wan|Piper|self-hosted|worker)\b|خودمیزبان|ورکر/i.test(s))).toEqual([]);
  });

  it('describes the architecture only as an orchestrator with specialist modules in isolated sandboxes', () => {
    expect(en.cosmos.universe.orchestratorBody).toMatch(/orchestrator/);
    expect(en.cosmos.universe.orchestratorBody).toMatch(/specialist module/);
    expect(en.cosmos.universe.orchestratorBody).toMatch(/isolated sandbox/);
  });

  it('keeps the video early-access chip short, with no technical explanation', () => {
    expect(en.cosmos.world.earlyChip).toBe('Plus · early access');
    expect(readFileSync(join(__dirname, 'WorldPage.tsx'), 'utf8')).toMatch(/worldKey === 'video' &&/);
  });
});
