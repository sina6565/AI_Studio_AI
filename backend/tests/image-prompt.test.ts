/**
 * Image Studio prompt enhancer (no network).
 */
import { IMAGE_STYLE_PRESETS, enhanceImageParams, styleKey } from '../src/providers/imagePrompt';

describe('enhanceImageParams', () => {
  it('adds the style vocabulary after the user\'s own words', () => {
    const out = enhanceImageParams({ prompt: 'a cat in a garden.', style: 'Photorealistic' });
    expect(out.prompt.startsWith('a cat in a garden. ')).toBe(true);
    expect(out.prompt).toContain(IMAGE_STYLE_PRESETS.photo);
    expect(out.promptEnhancement).toEqual({ original: 'a cat in a garden.', style: 'photo' });
  });

  it('leaves prompts without a style as written (live A/B: generic suffixes did not help)', () => {
    expect(enhanceImageParams({ prompt: 'mountain lake' }).prompt).toBe('mountain lake');
    expect(enhanceImageParams({ prompt: 'mountain lake' }).promptEnhancement).toBeUndefined();
  });

  it('leaves enhance:false and repeats alone, and maps hd to 8 FLUX steps', () => {
    expect(enhanceImageParams({ prompt: 'mountain lake', style: 'anime', enhance: false }).prompt).toBe('mountain lake');
    expect(enhanceImageParams({ prompt: 'lake, anime illustration', style: 'anime' }).prompt).toBe('lake, anime illustration');
    expect((enhanceImageParams({ prompt: 'lake', quality: 'hd' }) as any).steps).toBe(8);
    expect(enhanceImageParams({ prompt: 'lake', quality: 'hd', steps: 2 }).steps).toBe(2);
  });

  it('knows style aliases', () => {
    expect(styleKey('3D render')).toBe('3d');
    expect(styleKey('manga')).toBe('anime');
    expect(styleKey('nonsense')).toBeNull();
  });
});
