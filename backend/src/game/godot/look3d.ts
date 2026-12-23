/**
 * "Pro" 3D look for the 3D genres (arena3d, runner3d): which CC0 library assets a game uses.
 *
 * The plan may carry an optional `look` (the model / agent can only pick catalog ids of the right
 * kind, never URLs or paths). Anything it leaves out is filled from the prompt's theme and the
 * layout seed, so every 3D game gets a complete, coherent set: sky, ground + wall PBR textures,
 * an animated hero, a pickup model, three obstacle models and four decoration props.
 * `style: 'classic'` keeps the original primitive-shape scene (and old stored games).
 */
import { LIBRARY3D, Library3dId, idsOfKind } from '../../engine/catalog/library3d';
import { GameLook, lookSchema } from './look3dSchema';
import { THEMES, hashString } from './gamePlan';

export { lookSchema };
export type { GameLook };

export interface ResolvedLook {
  style: 'pro' | 'classic';
  sky: Library3dId;
  ground: Library3dId;
  wall: Library3dId;
  hero: Library3dId;
  pickup: Library3dId;
  obstacles: [Library3dId, Library3dId, Library3dId];
  props: [Library3dId, Library3dId, Library3dId, Library3dId];
  /** Lighting tuned to the sky. */
  light: { skyEnergy: number; ambient: number; exposure: number; sunEnergy: number; fog: number; groundTint: string };
}

type ThemeLook = Omit<ResolvedLook, 'style' | 'hero' | 'light'> & { tint?: string };

/** Same order as THEMES in gamePlan.ts (space, lava, forest, ocean, snow, desert, city, candy), then the default. */
const THEME_LOOKS: ThemeLook[] = [
  { sky: 'sky_night', ground: 'tex_metal', wall: 'tex_metal', pickup: 'star', obstacles: ['crate_strong', 'spike_block_wide', 'statue_block'], props: ['rock_tall', 'statue_obelisk', 'rock_tall', 'statue_obelisk'] },
  { sky: 'sky_dusk', ground: 'tex_rock', wall: 'tex_rock', pickup: 'jewel', obstacles: ['rock_large', 'spike_block_wide', 'log_large'], props: ['rock_tall', 'campfire', 'statue_obelisk', 'cactus'], tint: '#ffb89a' },
  { sky: 'sky_day', ground: 'tex_grass', wall: 'tex_planks', pickup: 'coin_gold', obstacles: ['crate', 'log_large', 'fence_planks'], props: ['tree_detailed', 'tree_pine', 'bush', 'mushrooms'] },
  { sky: 'sky_day', ground: 'tex_ground', wall: 'tex_planks', pickup: 'jewel', obstacles: ['barrel', 'log_large', 'fence_planks'], props: ['tree_palm', 'bush', 'rock_tall', 'flowers'], tint: '#f3dfb5' },
  { sky: 'sky_day', ground: 'tex_paving', wall: 'tex_rock', pickup: 'jewel', obstacles: ['crate_strong', 'log_large', 'fence_planks'], props: ['tree_snow', 'tree_snow', 'rock_tall', 'tree_pine'], tint: '#e4eefa' },
  { sky: 'sky_day', ground: 'tex_ground', wall: 'tex_paving', pickup: 'jewel', obstacles: ['statue_block', 'spike_block_wide', 'log_large'], props: ['cactus', 'tree_palm', 'rock_tall', 'statue_obelisk'], tint: '#f0cf9a' },
  { sky: 'sky_night', ground: 'tex_paving', wall: 'tex_asphalt', pickup: 'coin_gold', obstacles: ['crate_strong', 'spike_block_wide', 'barrel'], props: ['statue_obelisk', 'flag', 'chest', 'rock_tall'] },
  { sky: 'sky_day', ground: 'tex_paving', wall: 'tex_planks', pickup: 'heart', obstacles: ['barrel', 'fence_planks', 'crate'], props: ['mushrooms', 'flowers', 'tree', 'bush'], tint: '#ffd9ea' },
];
const DEFAULT_LOOK: ThemeLook = { sky: 'sky_dusk', ground: 'tex_paving', wall: 'tex_metal', pickup: 'coin_gold', obstacles: ['crate', 'spike_block_wide', 'log_large'], props: ['tree', 'rock_tall', 'bush', 'flag'] };

const LIGHT: Record<string, ResolvedLook['light']> = {
  sky_day: { skyEnergy: 1.0, ambient: 0.75, exposure: 1.0, sunEnergy: 1.4, fog: 0.0035, groundTint: '#ffffff' },
  sky_dusk: { skyEnergy: 1.1, ambient: 0.7, exposure: 1.1, sunEnergy: 1.2, fog: 0.005, groundTint: '#ffffff' },
  sky_night: { skyEnergy: 1.6, ambient: 0.9, exposure: 1.35, sunEnergy: 0.9, fog: 0.006, groundTint: '#ffffff' },
};

export const HEROES = idsOfKind('character');

/** Believable height range (metres) of each decoration prop, so a chest never stands as tall as a tree. */
export const PROP_HEIGHT: Record<string, [number, number]> = {
  tree: [3.2, 5.2], tree_pine: [3.5, 6], tree_snow: [3.5, 6], tree_detailed: [3.5, 5.5], tree_fall: [3.2, 5], tree_palm: [4, 6.5],
  cactus: [1.6, 3], rock_tall: [2, 4.5], bush: [0.9, 1.6], mushrooms: [0.5, 0.9], flowers: [0.4, 0.8], grass: [0.3, 0.6],
  statue_obelisk: [2.5, 4.5], campfire: [0.5, 0.8], flag: [1.6, 2.4], chest: [0.7, 1.0],
};

export function propHeight(id: string, t: number): number {
  const [lo, hi] = PROP_HEIGHT[id] || [1.5, 3.5];
  return Math.round((lo + (hi - lo) * t) * 100) / 100;
}

/** Fill the plan's look from the prompt's theme and the seed; the plan's own choices win. */
export function resolveLook(look: GameLook | undefined, prompt: string, seed: string): ResolvedLook {
  const index = THEMES.findIndex((t) => t.keys.test(prompt));
  const base = index >= 0 ? THEME_LOOKS[index] : DEFAULT_LOOK;
  const h = hashString(`look:${seed.replace(/:repair\d+$/, '')}`);
  const obstacles = [...(look?.obstacles || [])];
  for (const id of base.obstacles) if (obstacles.length < 3) obstacles.push(id);
  const props = [...(look?.props || [])];
  for (const id of base.props) if (props.length < 4) props.push(id);
  const sky = look?.sky || base.sky;
  const light = { ...(LIGHT[sky] || LIGHT.sky_day) };
  if (base.tint && !look?.ground) light.groundTint = base.tint;
  return {
    style: look?.style || 'pro',
    sky,
    ground: look?.ground || base.ground,
    wall: look?.wall || base.wall,
    hero: look?.hero || HEROES[h % HEROES.length],
    pickup: look?.pickup || base.pickup,
    obstacles: [obstacles[0], obstacles[1] || obstacles[0], obstacles[2] || obstacles[0]],
    props: [props[0], props[1] || props[0], props[2] || props[0], props[3] || props[1] || props[0]],
    light,
  };
}

/** Catalog animation names of the resolved hero (Kenney characters: idle / sprint / walk / jump / fall / die). */
export function heroAnims(look: ResolvedLook): Record<string, string> {
  return LIBRARY3D[look.hero].anims || {};
}

export { lookMenu } from './look3dMenu';
