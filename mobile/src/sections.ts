import { WORLD_FX, type Weather } from './worldFx';
import { WORLDS, type WorldId } from './worlds';

/**
 * Identity of every app section on mobile (Dashboard, Studio, Projects, Jobs,
 * Auth), mirroring the web (frontend components/cinematic/sections/sections.ts):
 * a HUD sector code, a colour and a particle weather, so every tab feels like
 * entering another level. The six worlds keep their identity from worldFx.ts.
 */
export type AppSectionId = 'dashboard' | 'studio' | 'projects' | 'jobs' | 'auth';
export type SectionId = AppSectionId | WorldId;

export interface SectionIdentity {
  id: SectionId;
  /** HUD sector code ("S-09"); Latin by design, a game readout. */
  code: string;
  /** Latin HUD label ("MISSION CONTROL"). */
  label: string;
  color: string;
  light: string;
  weather: Weather;
}

const APP: Record<AppSectionId, Omit<SectionIdentity, 'id'>> = {
  dashboard: { code: 'S-00', label: 'COMMAND DECK', color: '#F5B83D', light: '#FFE39A', weather: 'filmdust' },
  studio: { code: 'S-07', label: 'CREATION LAB', color: '#A78BFA', light: '#F0ABFC', weather: 'bokeh' },
  projects: { code: 'S-08', label: 'ARCHIVE', color: '#2FE0D0', light: '#A8FFF4', weather: 'voxels' },
  jobs: { code: 'S-09', label: 'MISSION CONTROL', color: '#FFAB3D', light: '#FFE1A8', weather: 'datarain' },
  auth: { code: 'S-AL', label: 'AIRLOCK', color: '#4FC3FF', light: '#B8F0FF', weather: 'waves' },
};

export const APP_SECTION_IDS = Object.keys(APP) as AppSectionId[];

const LABELS: Record<WorldId, string> = { game: 'GAME', web: 'WEB', video: 'VIDEO', audio: 'AUDIO', character: 'CHARACTER', threeD: '3D' };

export function sectionIdentity(id: SectionId): SectionIdentity {
  const world = WORLDS.find((w) => w.id === id);
  if (world) {
    return { id, code: WORLD_FX[world.id].sector, label: LABELS[world.id], color: world.color, light: world.light, weather: WORLD_FX[world.id].weather };
  }
  return { id, ...APP[id as AppSectionId] };
}

/** Deterministic progress pattern for the loader's energy bar (segment i of n lit at step s). */
export function litSegments(n: number, progress?: number): number {
  if (typeof progress !== 'number' || !Number.isFinite(progress)) return -1;
  return Math.round((Math.max(0, Math.min(100, progress)) / 100) * n);
}

/** Bottom tab of the signed-in app → its section, so each tab lights in its own colour. */
export const TAB_SECTIONS: Record<'Dashboard' | 'Studio' | 'Jobs' | 'Projects', AppSectionId> = {
  Dashboard: 'dashboard',
  Studio: 'studio',
  Jobs: 'jobs',
  Projects: 'projects',
};

/** Active tint, glow edge and soft fill of a tab; unknown routes fall back to the Command Deck. */
export function tabTheme(routeName: string): { tint: string; edge: string; fill: string } {
  const id = (TAB_SECTIONS as Record<string, AppSectionId>)[routeName] ?? 'dashboard';
  const s = sectionIdentity(id);
  return { tint: s.color, edge: `${s.color}66`, fill: `${s.color}14` };
}
