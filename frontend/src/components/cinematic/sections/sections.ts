/**
 * Identity of every app section (Dashboard, Studio, Projects, Jobs, Auth,
 * Plus, Earn) on top of the six worlds' identity from the cinematic landing.
 *
 * A section owns a HUD sector code, a colour grade, a particle weather and a
 * sound cue, exactly like a world does, so moving from the Command Deck into
 * Mission Control feels like loading another level. The six worlds reuse
 * WORLDS + WORLD_FX unchanged. Pure data, unit-tested without a DOM.
 */
import { WORLDS, type WorldKey } from '../worlds';
import { WORLD_FX, type ParticleKind, type SfxCueName } from '../fx/worldFx';

export type AppSectionKey = 'dashboard' | 'studio' | 'projects' | 'jobs' | 'auth' | 'plus' | 'earn';
export type SectionKey = AppSectionKey | WorldKey;

export interface SectionIdentity {
  key: SectionKey;
  /** HUD sector code ("S-09"). Latin by design: a game readout. */
  code: string;
  /** Latin HUD label ("MISSION CONTROL"); the readable title comes from i18n. */
  label: string;
  color: string;
  accent: string;
  /** Colour grade: [shadow tint, highlight tint]. */
  grade: [string, string];
  particles: ParticleKind;
  palette: string[];
  cue: SfxCueName;
  /** Base particle count for the ambient weather on a high-quality device. */
  count: number;
  /** i18n key of the readable section title. */
  titleKey: string;
  /** True for the six worlds (they also own painted scene art). */
  world: boolean;
}

const APP_SECTIONS: Record<AppSectionKey, Omit<SectionIdentity, 'key' | 'titleKey' | 'world'>> = {
  dashboard: {
    code: 'S-00', label: 'COMMAND DECK', color: '#f5b83d', accent: '#ffe39a', grade: ['#1a0f00', '#ffd77a'],
    particles: 'filmdust', palette: ['#ffd36b', '#f5b83d', '#fff1d6'], cue: 'enter-section', count: 70,
  },
  studio: {
    code: 'S-07', label: 'CREATION LAB', color: '#a78bfa', accent: '#f0abfc', grade: ['#12052a', '#e9d5ff'],
    particles: 'bokeh', palette: ['#a78bfa', '#f0abfc', '#e0f2fe'], cue: 'enter-soul', count: 46,
  },
  projects: {
    code: 'S-08', label: 'ARCHIVE', color: '#2fe0d0', accent: '#a8fff4', grade: ['#00201d', '#b9fff6'],
    particles: 'voxels', palette: ['#2fe0d0', '#a8fff4', '#ffffff'], cue: 'enter-forma', count: 34,
  },
  jobs: {
    code: 'S-09', label: 'MISSION CONTROL', color: '#ffab3d', accent: '#ffe1a8', grade: ['#1f0d00', '#ffd59a'],
    particles: 'datarain', palette: ['#ffab3d', '#ffe1a8', '#fff6e6'], cue: 'enter-digital', count: 46,
  },
  auth: {
    code: 'S-AL', label: 'AIRLOCK', color: '#4fc3ff', accent: '#b8f0ff', grade: ['#001626', '#c4f1ff'],
    particles: 'waves', palette: ['#4fc3ff', '#b8f0ff', '#8b5cf6'], cue: 'enter-sonic', count: 40,
  },
  plus: {
    code: 'S-PX', label: 'THE VAULT', color: '#ffd36b', accent: '#c084fc', grade: ['#180626', '#ffe7a3'],
    particles: 'bokeh', palette: ['#ffd36b', '#c084fc', '#fff6d6'], cue: 'enter-soul', count: 44,
  },
  earn: {
    code: 'S-RW', label: 'REWARD HALL', color: '#5fe08a', accent: '#ffd36b', grade: ['#001a0b', '#d8ffc2'],
    particles: 'embers', palette: ['#5fe08a', '#ffd36b', '#eaffd9'], cue: 'enter-forge', count: 70,
  },
};

export const APP_SECTION_KEYS = Object.keys(APP_SECTIONS) as AppSectionKey[];

const isWorld = (k: string): k is WorldKey => WORLDS.some((w) => w.key === k);

export function sectionIdentity(key: SectionKey): SectionIdentity {
  if (isWorld(key)) {
    const w = WORLDS.find((d) => d.key === key)!;
    const fx = WORLD_FX[key];
    return {
      key, code: fx.sector, label: w.label, color: w.color, accent: w.accent, grade: fx.grade,
      particles: fx.particles, palette: fx.palette, cue: fx.cue, count: Math.round(fx.count * 0.6),
      titleKey: `cine.worlds.${key}.title`, world: true,
    };
  }
  return { key, ...APP_SECTIONS[key], titleKey: `cineUi.sections.${key}`, world: false };
}

/** Which section a route belongs to (drives the page transition and the shell tint). */
export function sectionForPath(pathname: string, search = ''): SectionKey {
  const type = new URLSearchParams(search).get('type');
  if (pathname === '/studio') return type === 'game' ? 'game' : 'studio';
  if (pathname === '/studio/video') return 'video';
  if (pathname === '/studio/audio') return 'audio';
  if (pathname === '/studio/character') return 'character';
  if (pathname === '/studio/asset3d') return 'threeD';
  if (pathname === '/studio/3d' || pathname.startsWith('/play/')) return 'game';
  if (pathname === '/website-builder') return 'web';
  if (pathname.startsWith('/projects')) return 'projects';
  if (pathname.startsWith('/jobs')) return 'jobs';
  if (pathname === '/plus' || pathname === '/pricing') return 'plus';
  if (pathname === '/earn-credits') return 'earn';
  if (pathname === '/login' || pathname === '/signup') return 'auth';
  return 'dashboard';
}

/** CSS custom properties every section surface reads. */
export function sectionVars(id: SectionIdentity): Record<string, string> {
  return { '--sc': id.color, '--sa': id.accent, '--g0': id.grade[0], '--g1': id.grade[1] };
}
