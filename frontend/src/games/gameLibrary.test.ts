import { describe, expect, it, vi } from 'vitest';
import {
  creditLine, fetchGameLibrary, fetchGameLibraryItem, gameLibraryQueryString, modelUrlForWeb, resolveActionClip,
} from './gameLibrary';

const fighter = {
  id: 'mini-characters-character-male-a',
  name: 'character male a',
  author: 'Kenney (www.kenney.nl)',
  licence: 'CC0-1.0',
  source: 'https://kenney.nl/assets/mini-characters',
  url: 'https://huggingface.co/datasets/90nili/sina-game-library/resolve/main/models/character/mini-characters/character-male-a.glb',
  files: { meshopt: 'https://huggingface.co/datasets/90nili/sina-game-library/resolve/main/models/character/mini-characters/character-male-a.meshopt.glb' },
  animations: { idle: 'idle', walk: 'walk', run: 'sprint', punch: 'attack-melee-right', kick: 'attack-kick-right', hit: 'hit' },
  clips: ['static', 'idle', 'walk', 'sprint', 'jump', 'die', 'attack-melee-right', 'attack-kick-right', 'hit'],
};

describe('game library client', () => {
  it('builds query strings without empty values', () => {
    expect(gameLibraryQueryString({ category: 'character', tag: '', actions: 'punch,kick', limit: 5 })).toBe('?category=character&actions=punch%2Ckick&limit=5');
    expect(gameLibraryQueryString({})).toBe('');
  });

  it('maps canonical actions to clips with fallbacks', () => {
    expect(resolveActionClip(fighter, 'punch')).toBe('attack-melee-right');
    expect(resolveActionClip(fighter, 'run')).toBe('sprint');
    expect(resolveActionClip(fighter, 'jump')).toBe('jump');
    expect(resolveActionClip(fighter, 'death')).toBe('die');
    expect(resolveActionClip({ clips: ['Idle'] }, 'shoot')).toBeUndefined();
  });

  it('prefers the meshopt sibling on the web and writes credit lines', () => {
    expect(modelUrlForWeb(fighter)).toMatch(/\.meshopt\.glb$/);
    expect(modelUrlForWeb({ url: fighter.url })).toBe(fighter.url);
    expect(creditLine(fighter)).toContain('CC0-1.0');
  });

  it('calls the catalog API and surfaces errors', async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify({ success: true, data: { total: 1, items: [fighter], limit: 50, offset: 0, version: 'v', baseUrl: 'b' } }), { status: 200 }));
    const page = await fetchGameLibrary({ category: 'character' }, '/api/v1/', ok as unknown as typeof fetch);
    expect(ok).toHaveBeenCalledWith('/api/v1/game-library?category=character');
    expect(page.items[0].id).toBe(fighter.id);
    const missing = vi.fn(async () => new Response(JSON.stringify({ success: false, error: { message: 'No such game library item' } }), { status: 404 }));
    await expect(fetchGameLibraryItem('nope', '/api/v1', missing as unknown as typeof fetch)).rejects.toThrow('No such game library item');
  });
});
