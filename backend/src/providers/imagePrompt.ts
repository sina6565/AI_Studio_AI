/**
 * SINA AI STUDIO - image prompt enhancer for the Image Studio (original SINA code).
 *
 * FLUX-schnell (Cloudflare Workers AI) and Pollinations follow a prompt literally, so a
 * bare "a cat in a garden" gives a flat, generic picture. For user-facing image jobs the
 * Orchestrator passes the request through here first:
 *   - a style preset the user picked (photo, cinematic, anime, illustration, 3d, watercolor,
 *     logo, pixel-art, product, digital-art) adds that look's vocabulary;
 *   - without a style the prompt is left as written: a live A/B on Pollinations (2026-12-25)
 *     showed generic "quality" suffixes and lens / depth-of-field words can make a scene
 *     worse (a blurred close-up instead of the room), so none are added;
 *   - quality "hd" asks Cloudflare FLUX for its maximum 8 steps (default 4);
 *   - `enhance: false` and prompts that already carry the preset's words are left untouched.
 * The user's own words always come first and are never removed. Game / 3D pipelines call
 * the providers directly and are not affected.
 */
import { ImageGenParams } from './interfaces/IProvider';

export const IMAGE_STYLE_PRESETS: Record<string, string> = {
  photo: 'professional photograph, realistic textures, natural light, sharp focus throughout, high detail',
  cinematic: 'cinematic film still, dramatic lighting, anamorphic lens, rich color grading, atmospheric depth',
  anime: 'anime illustration, clean line art, vibrant cel shading, expressive characters, detailed background',
  illustration: 'editorial illustration, bold shapes, harmonious color palette, clean composition',
  'digital-art': 'digital painting, concept art, rich detail, dramatic composition, vivid colors',
  '3d': '3D render, soft global illumination, physically based materials, studio lighting, high detail',
  watercolor: 'watercolor painting, soft washes, paper texture, delicate brush strokes',
  logo: 'minimal vector logo, flat design, simple geometric shapes, centered on a plain background, no text artifacts',
  'pixel-art': 'pixel art, crisp 16-bit sprites, limited palette, clean pixels',
  product: 'studio product photo, seamless background, softbox lighting, crisp reflections, commercial quality',
};

const STYLE_ALIASES: Record<string, string> = {
  photorealistic: 'photo', realistic: 'photo', photography: 'photo', film: 'cinematic', movie: 'cinematic',
  manga: 'anime', cartoon: 'illustration', art: 'digital-art', digital: 'digital-art', render: '3d', '3d-render': '3d',
  painting: 'watercolor', pixel: 'pixel-art', vivid: 'digital-art', natural: 'photo',
};


export function styleKey(style: unknown): string | null {
  const key = String(style || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (!key) return null;
  if (IMAGE_STYLE_PRESETS[key]) return key;
  return STYLE_ALIASES[key] || null;
}

export function enhanceImageParams<T extends ImageGenParams & { enhance?: boolean }>(params: T): T & { promptEnhancement?: { original: string; style: string | null } } {
  if (!params || typeof params.prompt !== 'string') return params;
  const original = params.prompt.trim();
  if (!original || params.enhance === false) return params;
  const style = styleKey(params.style);
  const out: any = { ...params };
  if (params.quality === 'hd' && params.steps === undefined) out.steps = 8;
  if (!style) return out;
  const cue = IMAGE_STYLE_PRESETS[style];
  // Do not repeat cues the user already wrote.
  if (original.toLowerCase().includes(cue.split(',')[0].toLowerCase())) return out;
  out.prompt = `${original.replace(/[.\s]+$/, '')}. ${cue}`;
  out.promptEnhancement = { original, style };
  return out;
}
