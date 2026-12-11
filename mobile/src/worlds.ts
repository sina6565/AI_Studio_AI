/** The six worlds that orbit the SINA core on Home. */
export type WorldId = 'game' | 'web' | 'video' | 'audio' | 'character' | 'threeD';

export interface WorldDef {
  id: WorldId;
  /** Main planet colour and its lit / shaded tones. */
  color: string;
  light: string;
  shade: string;
  /** 0 = inner orbit, 1 = outer orbit. */
  ring: 0 | 1;
  /** Starting angle on the orbit, in degrees (0 = top). */
  phase: number;
  /** Planet diameter relative to the stage size. */
  size: number;
  /** Draws a Saturn-style ring around the planet. */
  ringed?: boolean;
  /** True when the world has a working builder in the app today. */
  builder: boolean;
}

export const WORLDS: WorldDef[] = [
  { id: 'game', color: '#2F8CFF', light: '#9CD2FF', shade: '#0B2A66', ring: 0, phase: 330, size: 0.16, ringed: true, builder: true },
  { id: 'web', color: '#22C7C9', light: '#A6F4EE', shade: '#07484F', ring: 0, phase: 90, size: 0.13, builder: true },
  { id: 'video', color: '#E0507A', light: '#FFB3C7', shade: '#5A0F2A', ring: 0, phase: 210, size: 0.12, builder: false },
  { id: 'audio', color: '#9A6BFF', light: '#D9C8FF', shade: '#2B1468', ring: 1, phase: 30, size: 0.115, builder: false },
  { id: 'character', color: '#3FCF8E', light: '#B9F5D8', shade: '#0C4A31', ring: 1, phase: 150, size: 0.115, builder: false },
  { id: 'threeD', color: '#F08A3C', light: '#FFD2A8', shade: '#5E2A08', ring: 1, phase: 270, size: 0.12, builder: false },
];

export function getWorld(id: WorldId): WorldDef {
  return WORLDS.find((w) => w.id === id) ?? WORLDS[0];
}

export function isWorldId(value: unknown): value is WorldId {
  return typeof value === 'string' && WORLDS.some((w) => w.id === value);
}
