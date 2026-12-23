import type { WorldId } from './worlds';

/**
 * Per-world identity on mobile, mirroring the web landing (frontend
 * components/cinematic/fx/worldFx.ts): a HUD sector code and a particle
 * "weather" drawn over the world's scene.
 */
export type Weather = 'embers' | 'datarain' | 'filmdust' | 'waves' | 'bokeh' | 'voxels';

export const WORLD_FX: Record<WorldId, { sector: string; weather: Weather }> = {
  game: { sector: 'S-01', weather: 'embers' },
  web: { sector: 'S-02', weather: 'datarain' },
  video: { sector: 'S-03', weather: 'filmdust' },
  audio: { sector: 'S-04', weather: 'waves' },
  character: { sector: 'S-05', weather: 'bokeh' },
  threeD: { sector: 'S-06', weather: 'voxels' },
};

/** Deterministic particle layout (no Math.random in render, stable in tests). */
export function particleSeeds(n: number, seed = 7): { x: number; delay: number; size: number; speed: number }[] {
  let s = seed;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  return Array.from({ length: n }, () => ({ x: rnd(), delay: rnd(), size: rnd(), speed: 0.6 + rnd() * 0.8 }));
}
