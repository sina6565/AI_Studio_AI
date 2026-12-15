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
  /**
   * True when the world has a working creator in the app. Game and Web use the
   * one-prompt builders; Video, Audio, Character and 3D use WorldCreator.
   */
  builder: boolean;
}

export const WORLDS: WorldDef[] = [
  { id: 'game', color: '#FF9A2E', light: '#FFD36B', shade: '#5A2A06', ring: 0, phase: 210, size: 0.2, builder: true },
  { id: 'web', color: '#38A8FF', light: '#8FE8FF', shade: '#0B2A66', ring: 0, phase: 90, size: 0.17, builder: true },
  { id: 'video', color: '#FF5A3C', light: '#FFC46B', shade: '#5A120A', ring: 0, phase: 300, size: 0.165, builder: true },
  { id: 'audio', color: '#B45CFF', light: '#F0A8FF', shade: '#2B1468', ring: 1, phase: 30, size: 0.16, builder: true },
  { id: 'character', color: '#FF5FC1', light: '#9FF3FF', shade: '#4A0F38', ring: 1, phase: 150, size: 0.16, builder: true },
  { id: 'threeD', color: '#3FB8FF', light: '#A8F4FF', shade: '#06305A', ring: 1, phase: 270, size: 0.165, builder: true },
];

export function getWorld(id: WorldId): WorldDef {
  return WORLDS.find((w) => w.id === id) ?? WORLDS[0];
}

export function isWorldId(value: unknown): value is WorldId {
  return typeof value === 'string' && WORLDS.some((w) => w.id === value);
}
