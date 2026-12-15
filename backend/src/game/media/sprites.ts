/**
 * SINA procedural pixel-art sprites (original SINA code).
 *
 * Every sprite is drawn on a small grid from a seeded "shape mask" and mirrored
 * so it reads as a character, then shaded (top light, bottom shadow), given a
 * one-pixel dark outline and written as a PNG. Colours come from the game's
 * theme palette, nudged by the seed, so art always matches the level.
 *
 *   player       side-view hero (platformer2d / runner2d), 16×20, eyes + feet
 *   player_top   top-down hero (topdown_shooter2d), 16×16, points up (+Y forward is rotated in Godot)
 *   enemy        mirrored creature with eyes, 16×16
 *   pickup       coin / ring / gem / star by the plan's item shape, 16×16
 *   tile_top     platform surface tile, 32×32 (grass/lip + texture)
 *   tile_fill    platform body tile, 32×32
 *   wall         wall / arena border tile, 32×32 bricks
 *   crate        crate, 32×32
 *   spikes       one spike tooth, 16×16 (tiled along a hazard)
 *
 * Godot draws them with nearest filtering, so they stay crisp at any scale.
 */
import { Rng, createRng } from './rng';
import { Bitmap, createBitmap, encodePng } from './encoders';

export const SPRITE_KINDS = ['player', 'player_top', 'enemy', 'pickup', 'tile_top', 'tile_fill', 'wall', 'crate', 'spikes'] as const;
export type SpriteKind = (typeof SPRITE_KINDS)[number];

export interface SpritePalette { player: string; item: string; obstacle: string; floor: string; wall: string; sky: string; light: string }
export type ItemShape = 'sphere' | 'torus' | 'box' | 'prism';

type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const v = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
export const mix = (a: RGB, b: RGB, t: number): RGB => [clamp(a[0] + (b[0] - a[0]) * t), clamp(a[1] + (b[1] - a[1]) * t), clamp(a[2] + (b[2] - a[2]) * t)];
const lighten = (c: RGB, t: number): RGB => mix(c, [255, 255, 255], t);
const darken = (c: RGB, t: number): RGB => mix(c, [0, 0, 0], t);
/** Small seeded hue/brightness nudge so two games with one theme still look different. */
function nudge(c: RGB, rng: Rng): RGB {
  const k = rng.range(-18, 18);
  const j = rng.range(-12, 12);
  return [clamp(c[0] + k), clamp(c[1] + j), clamp(c[2] - k * 0.5)];
}

function setPx(img: Bitmap, x: number, y: number, c: RGB, a = 255): void {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.rgba[i] = c[0]; img.rgba[i + 1] = c[1]; img.rgba[i + 2] = c[2]; img.rgba[i + 3] = a;
}
const alphaAt = (img: Bitmap, x: number, y: number): number => (x < 0 || y < 0 || x >= img.width || y >= img.height ? 0 : img.rgba[(y * img.width + x) * 4 + 3]);

/** Dark outline around every opaque pixel (4-neighbourhood). */
function outline(img: Bitmap, c: RGB): void {
  const marks: Array<[number, number]> = [];
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      if (alphaAt(img, x, y)) continue;
      if (alphaAt(img, x - 1, y) || alphaAt(img, x + 1, y) || alphaAt(img, x, y - 1) || alphaAt(img, x, y + 1)) marks.push([x, y]);
    }
  }
  for (const [x, y] of marks) setPx(img, x, y, c);
}

/**
 * Mirrored creature from a mask: 2 = always body, 1 = body with probability,
 * 0 = empty. The left half is decided, the right half mirrors it.
 */
function creature(mask: number[][], body: RGB, rng: Rng, fill = 0.55): Bitmap {
  const h = mask.length;
  const half = mask[0].length;
  const img = createBitmap(half * 2 + 2, h + 2);
  const on: boolean[][] = mask.map((row) => row.map((cell) => cell === 2 || (cell === 1 && rng.chance(fill))));
  const top = lighten(body, 0.3);
  const bottom = darken(body, 0.3);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < half; x += 1) {
      if (!on[y][x]) continue;
      const shade = y < h * 0.3 ? top : y > h * 0.75 ? bottom : body;
      const edge = x === 0 || !on[y][x - 1];
      const c = edge ? mix(shade, bottom, 0.35) : shade;
      setPx(img, 1 + x, 1 + y, c);
      setPx(img, 1 + half * 2 - 1 - x, 1 + y, c);
    }
  }
  return img;
}

function eyes(img: Bitmap, y: number, spread: number, rng: Rng, pupil: RGB = [18, 18, 28]): void {
  const cx = img.width / 2;
  const white: RGB = [245, 245, 250];
  const look = rng.pick([0, 0, 1]);
  for (const side of [-1, 1]) {
    const ex = Math.round(cx + side * spread - (side > 0 ? 1 : 0));
    setPx(img, ex, y, white); setPx(img, ex, y + 1, white);
    setPx(img, ex + (side > 0 ? -1 : 1) * 0, y + look, pupil);
  }
}

function playerSide(p: SpritePalette, rng: Rng): Bitmap {
  // 7 columns (mirrored to 14) × 18 rows: head, torso, legs.
  const M = [
    [0, 0, 0, 1, 2, 2, 2], [0, 0, 1, 2, 2, 2, 2], [0, 0, 2, 2, 2, 2, 2], [0, 0, 2, 2, 2, 2, 2], [0, 0, 2, 2, 2, 2, 2], [0, 0, 1, 2, 2, 2, 2],
    [0, 0, 0, 1, 2, 2, 2], [0, 1, 1, 2, 2, 2, 2], [0, 1, 2, 2, 2, 2, 2], [1, 1, 2, 2, 2, 2, 2], [1, 1, 2, 2, 2, 2, 2], [0, 1, 2, 2, 2, 2, 2],
    [0, 0, 2, 2, 2, 2, 2], [0, 0, 2, 2, 2, 1, 1], [0, 0, 2, 2, 2, 0, 0], [0, 0, 2, 2, 2, 0, 0], [0, 0, 2, 2, 1, 0, 0], [0, 1, 2, 2, 2, 0, 0],
  ];
  const body = nudge(hexToRgb(p.player), rng);
  const img = creature(M, body, rng, 0.6);
  // Accent band (belt / scarf) in the item colour.
  const accent = hexToRgb(p.item);
  const beltY = 1 + 12;
  for (let x = 3; x < img.width - 3; x += 1) if (alphaAt(img, x, beltY)) setPx(img, x, beltY, accent);
  eyes(img, 1 + 3, 2, rng);
  outline(img, darken(body, 0.72));
  return pad(img, 16, 20);
}

function playerTop(p: SpritePalette, rng: Rng): Bitmap {
  // Points up: nose at the top, shoulders / wings in the middle.
  const M = [
    [0, 0, 0, 0, 0, 2], [0, 0, 0, 0, 1, 2], [0, 0, 0, 0, 2, 2], [0, 0, 0, 1, 2, 2], [0, 0, 1, 2, 2, 2], [0, 1, 2, 2, 2, 2],
    [1, 1, 2, 2, 2, 2], [1, 2, 2, 2, 2, 2], [1, 2, 2, 2, 2, 2], [1, 1, 2, 2, 2, 2], [0, 1, 1, 2, 2, 2], [0, 0, 1, 1, 2, 2],
  ];
  const body = nudge(hexToRgb(p.player), rng);
  const img = creature(M, body, rng, 0.7);
  const cockpit = lighten(hexToRgb(p.light), 0.2);
  const cx = img.width / 2;
  for (const y of [4, 5]) { setPx(img, cx - 1, 1 + y, cockpit); setPx(img, cx, 1 + y, cockpit); }
  const flame = hexToRgb(p.item);
  setPx(img, cx - 1, img.height - 1, flame); setPx(img, cx, img.height - 1, flame);
  outline(img, darken(body, 0.72));
  return pad(img, 16, 16);
}

function enemy(p: SpritePalette, rng: Rng): Bitmap {
  const M = [
    [0, 0, 1, 1, 0, 0], [0, 1, 1, 2, 2, 2], [0, 1, 2, 2, 2, 2], [1, 2, 2, 2, 2, 2], [1, 2, 2, 2, 2, 2], [1, 1, 2, 2, 2, 2],
    [0, 1, 2, 2, 2, 2], [1, 1, 2, 2, 2, 1], [1, 0, 1, 2, 1, 1], [1, 0, 0, 1, 0, 1], [0, 1, 0, 0, 1, 0],
  ];
  const base = mix(hexToRgb(p.obstacle), [255, 48, 80], 0.35);
  const body = nudge(base, rng);
  const img = creature(M, body, rng, 0.5);
  eyes(img, 1 + 3, 2, rng, [255, 240, 80]);
  outline(img, darken(body, 0.75));
  return pad(img, 16, 16);
}

function pickup(p: SpritePalette, shape: ItemShape, rng: Rng): Bitmap {
  const img = createBitmap(16, 16);
  const c = nudge(hexToRgb(p.item), rng);
  const hi = lighten(c, 0.55);
  const lo = darken(c, 0.35);
  const inside = (x: number, y: number): number => {
    const dx = x - 7.5;
    const dy = y - 7.5;
    switch (shape) {
      case 'torus': { const r = Math.hypot(dx, dy); return r <= 6.5 && r >= 3.2 ? 1 : 0; }
      case 'box': return Math.abs(dx) + Math.abs(dy) <= 7 ? 1 : 0;
      case 'prism': {
        const a = Math.atan2(dy, dx) + Math.PI / 2;
        const r = Math.hypot(dx, dy);
        const k = Math.abs(((a / (2 * Math.PI / 5)) % 1 + 1) % 1 - 0.5) * 2;
        return r <= 3.2 + 4 * k ? 1 : 0;
      }
      default: return Math.hypot(dx, dy) <= 6.6 ? 1 : 0;
    }
  };
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (!inside(x, y)) continue;
      const light = (x + y) < 12 ? hi : (x + y) > 19 ? lo : c;
      setPx(img, x, y, light);
    }
  }
  // Glint.
  setPx(img, 5, 4, [255, 255, 255]); setPx(img, 4, 5, [255, 255, 255]);
  if (shape === 'sphere') for (let y = 5; y <= 10; y += 1) setPx(img, 8, y, lo);
  outline(img, darken(c, 0.7));
  return img;
}

/** 32×32 tiles are drawn at 16×16 and doubled (chunky pixels like the sprites). */
function upscale2(img: Bitmap): Bitmap {
  const out = createBitmap(img.width * 2, img.height * 2);
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      const s = ((y >> 1) * img.width + (x >> 1)) * 4;
      const d = (y * out.width + x) * 4;
      out.rgba[d] = img.rgba[s]; out.rgba[d + 1] = img.rgba[s + 1]; out.rgba[d + 2] = img.rgba[s + 2]; out.rgba[d + 3] = img.rgba[s + 3];
    }
  }
  return out;
}

function tile(kind: 'tile_top' | 'tile_fill' | 'wall' | 'crate', p: SpritePalette, rng: Rng): Bitmap {
  const img = createBitmap(16, 16);
  const base = nudge(hexToRgb(kind === 'wall' ? p.wall : kind === 'crate' ? p.obstacle : p.floor), rng);
  const dark = darken(base, 0.28);
  const lightC = lighten(base, 0.18);
  for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) setPx(img, x, y, rng.chance(0.12) ? (rng.chance(0.5) ? dark : lightC) : base);
  if (kind === 'tile_top') {
    const lip = mix(hexToRgb(p.floor), hexToRgb(p.light), 0.45);
    const lipDark = darken(lip, 0.25);
    for (let x = 0; x < 16; x += 1) {
      const depth = 3 + (rng.chance(0.35) ? 1 : 0);
      for (let y = 0; y < depth; y += 1) setPx(img, x, y, y === depth - 1 ? lipDark : lip);
    }
    for (let x = 0; x < 16; x += rng.int(3, 5)) setPx(img, x, 0, lighten(lip, 0.35));
  } else if (kind === 'wall') {
    for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x += 1) setPx(img, x, y, dark);
    for (let row = 0; row < 4; row += 1) for (let x = row % 2 === 0 ? 0 : 4; x < 16; x += 8) for (let y = row * 4; y < row * 4 + 4; y += 1) setPx(img, x, y, dark);
  } else if (kind === 'crate') {
    const plank = lighten(base, 0.1);
    for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) setPx(img, x, y, y % 5 === 0 ? dark : plank);
    for (let i = 0; i < 16; i += 1) { setPx(img, i, i, dark); setPx(img, 15 - i, i, dark); }
    for (let i = 0; i < 16; i += 1) { setPx(img, i, 0, darken(base, 0.5)); setPx(img, i, 15, darken(base, 0.5)); setPx(img, 0, i, darken(base, 0.5)); setPx(img, 15, i, darken(base, 0.5)); }
  } else {
    // Fill: a few stones / roots.
    for (let k = 0; k < 3; k += 1) {
      const sx = rng.int(1, 13);
      const sy = rng.int(1, 13);
      setPx(img, sx, sy, dark); setPx(img, sx + 1, sy, dark); setPx(img, sx, sy + 1, lightC);
    }
  }
  return upscale2(img);
}

function spikes(p: SpritePalette, rng: Rng): Bitmap {
  const img = createBitmap(16, 16);
  const c = nudge(hexToRgb(p.obstacle), rng);
  for (let y = 0; y < 16; y += 1) {
    const half = (y + 1) / 2;
    for (let x = 0; x < 16; x += 1) {
      const dx = x - 7.5;
      if (Math.abs(dx) <= half) setPx(img, x, y, dx < 0 ? lighten(c, 0.3) : darken(c, 0.15));
    }
  }
  outline(img, darken(c, 0.7));
  return img;
}

/** Centre a bitmap on a larger transparent canvas. */
function pad(img: Bitmap, width: number, height: number): Bitmap {
  if (img.width >= width && img.height >= height) return img;
  const out = createBitmap(Math.max(width, img.width), Math.max(height, img.height));
  const ox = Math.floor((out.width - img.width) / 2);
  const oy = out.height - img.height;
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      const s = (y * img.width + x) * 4;
      const d = ((y + oy) * out.width + x + ox) * 4;
      for (let k = 0; k < 4; k += 1) out.rgba[d + k] = img.rgba[s + k];
    }
  }
  return out;
}

export function generateSpriteBitmap(kind: SpriteKind, palette: SpritePalette, itemShape: ItemShape, seed: string): Bitmap {
  const rng = createRng(`sprite:${kind}:${seed}`);
  switch (kind) {
    case 'player': return playerSide(palette, rng);
    case 'player_top': return playerTop(palette, rng);
    case 'enemy': return enemy(palette, rng);
    case 'pickup': return pickup(palette, itemShape, rng);
    case 'spikes': return spikes(palette, rng);
    default: return tile(kind, palette, rng);
  }
}

export function generateSprite(kind: SpriteKind, palette: SpritePalette, itemShape: ItemShape, seed: string): Buffer {
  return encodePng(generateSpriteBitmap(kind, palette, itemShape, seed));
}
