import { describe, expect, it, vi } from 'vitest';
import {
  contentUrl, demoContentBase, formatBytes, gameFor, isDemoManifest, loadDemoManifest, localizeDigits, presetLabel, DemoPreset,
} from './manifest';

const preset = (over: Partial<DemoPreset> = {}): DemoPreset => ({
  id: 'forest',
  prompt: { en: 'An enchanted forest adventure: more', fa: 'جنگل جادویی: بیشتر' },
  outputs: {
    audio: { music: { path: 'audio/forest-music.wav', bytes: 10, prompt: 'p', duration: 24, mood: 'happy', bpm: 120, seed: 's', provider: 'x', license: 'l', ms: 1 }, sfx: [] },
    model: { path: 'models/forest.glb', bytes: 10, prompt: 'tree', provider: 'sina-procedural', kind: 'tree', triangles: 10, license: 'l', ms: 1 },
    voice: { available: false, reason: 'none' },
  },
  plan: { genre: null, musicMood: 'happy', bpm: 120, modelKind: 'tree' },
  ...over,
});

describe('demo manifest helpers', () => {
  it('builds the content base from Vite BASE_URL', () => {
    expect(demoContentBase('/AI_Studio_AI/')).toBe('/AI_Studio_AI/demo/');
    expect(demoContentBase('/x')).toBe('/x/demo/');
  });

  it('refuses paths that could leave the content folder', () => {
    expect(contentUrl('/b/demo/', 'audio/a.wav')).toBe('/b/demo/audio/a.wav');
    for (const bad of ['../secret', '/etc/passwd', 'https://evil.example/x', 'javascript:alert(1)', '']) {
      expect(() => contentUrl('/b/demo/', bad)).toThrow();
    }
  });

  it('validates the manifest shape', () => {
    expect(isDemoManifest({ presets: [preset()] })).toBe(true);
    expect(isDemoManifest({ presets: [{ id: 'x' }] })).toBe(false);
    expect(isDemoManifest(null)).toBe(false);
  });

  it('falls back to the other language game build', () => {
    const game = { path: 'games/x-en/index.html', bytes: 1, prompt: 'p', genre: 'runner2d', selfTest: true, soakClean: true, ms: 1 };
    expect(gameFor(preset(), 'en')).toBeNull();
    expect(gameFor(preset({ outputs: { ...preset().outputs, game: { en: game } } }), 'fa')).toBe(game);
  });

  it('uses the short label, or the prompt head', () => {
    expect(presetLabel(preset(), 'en')).toBe('An enchanted forest adventure');
    expect(presetLabel(preset({ label: { en: 'Forest', fa: 'جنگل' } }), 'fa')).toBe('جنگل');
  });

  it('formats sizes and Persian digits', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(localizeDigits('137 BPM', 'fa')).toBe('۱۳۷ BPM');
    expect(localizeDigits(42, 'en')).toBe('42');
  });

  it('loads and checks the manifest over fetch', async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify({ generatedAt: 'x', commit: null, engine: null, presets: [preset()] })));
    await expect(loadDemoManifest('/b/demo/', ok as unknown as typeof fetch)).resolves.toMatchObject({ presets: [{ id: 'forest' }] });
    expect(ok).toHaveBeenCalledWith('/b/demo/manifest.json', { cache: 'no-cache' });
    const bad = vi.fn(async () => new Response('{"nope":1}'));
    await expect(loadDemoManifest('/b/demo/', bad as unknown as typeof fetch)).rejects.toThrow(/unexpected shape/);
    const missing = vi.fn(async () => new Response('', { status: 404 }));
    await expect(loadDemoManifest('/b/demo/', missing as unknown as typeof fetch)).rejects.toThrow(/404/);
  });
});
