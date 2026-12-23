/**
 * 14-day launch campaign (owner, 2026-12-21). One place for the dates and the
 * day-by-day line-up; copy lives in i18n/locales/campaign.*.json and the
 * content calendar in docs/campaign/.
 *
 * LAUNCH_DATE can be overridden at build time with VITE_LAUNCH_DATE (ISO 8601
 * with an offset, e.g. 2027-01-03T10:00:00+03:30). The campaign's day 1 is the
 * calendar day (Tehran time) 13 days before launch day, so day 14 = launch day.
 */
export const CAMPAIGN_DAYS = 14;

function env(): Record<string, string | undefined> {
  try {
    return (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  } catch {
    return {};
  }
}

/**
 * Campaign mode (owner, 2026-12-21): until launch nobody can run a feature.
 * Visitors browse every page and world; every action opens "Coming soon —
 * register your email for early access", and the only form is that email
 * registration. On by default; VITE_CAMPAIGN_MODE=false turns it off. Unit
 * tests (vitest) run with it off unless they ask for it.
 */
export const CAMPAIGN_MODE: boolean = env().VITE_CAMPAIGN_MODE
  ? env().VITE_CAMPAIGN_MODE === 'true'
  : env().MODE !== 'test';
/** Default: launch day is 14 days after the merge date (2026-12-21), 10:00 Tehran. Owner to confirm. */
export const DEFAULT_LAUNCH_DATE = '2027-01-03T10:00:00+03:30';
const TEHRAN_OFFSET_MS = 3.5 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

function readEnvLaunch(): string | undefined {
  const v = env().VITE_LAUNCH_DATE;
  return v && !Number.isNaN(Date.parse(v)) ? v : undefined;
}

export const LAUNCH_DATE = new Date(readEnvLaunch() ?? DEFAULT_LAUNCH_DATE);

/** Midnight (Tehran) of the campaign's first day. */
export function campaignStart(launch: Date = LAUNCH_DATE): Date {
  const local = launch.getTime() + TEHRAN_OFFSET_MS;
  const launchMidnight = local - (((local % DAY_MS) + DAY_MS) % DAY_MS) - TEHRAN_OFFSET_MS;
  return new Date(launchMidnight - (CAMPAIGN_DAYS - 1) * DAY_MS);
}

/** Today's campaign day: 0 before it starts, 1…14 during it, 14 after launch. */
export function campaignDay(now: Date = new Date(), launch: Date = LAUNCH_DATE): number {
  const diff = now.getTime() - campaignStart(launch).getTime();
  if (diff < 0) return 0;
  return Math.min(CAMPAIGN_DAYS, Math.floor(diff / DAY_MS) + 1);
}

export interface Countdown { days: number; hours: number; minutes: number; seconds: number; done: boolean }

export function countdown(now: Date = new Date(), launch: Date = LAUNCH_DATE): Countdown {
  const left = Math.max(0, launch.getTime() - now.getTime());
  const s = Math.floor(left / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, done: left === 0 };
}

export type CampaignKey =
  | 'film' | 'video' | 'game' | 'character' | 'city' | 'audio' | 'voice'
  | 'website' | 'image' | 'agents' | 'mobile' | 'plans' | 'community' | 'launch';

export interface CampaignDay {
  day: number;
  key: CampaignKey;
  /** Visual under /public (already in the repo). */
  visual: string;
  /** Where the card's button goes (explore mode: guests can open every studio). */
  to: string;
  color: string;
}

const B = '/brand/';
export const CAMPAIGN: CampaignDay[] = [
  { day: 1, key: 'film', visual: `${B}intro/sina-intro-poster.webp`, to: '/', color: '#f5c451' },
  { day: 2, key: 'video', visual: `${B}universe/world-video.webp`, to: '/studio/video', color: '#ff5a3c' },
  { day: 3, key: 'game', visual: `${B}universe/world-game.webp`, to: '/studio?type=game', color: '#ff9a2e' },
  { day: 4, key: 'character', visual: `${B}universe/world-character.webp`, to: '/studio/character', color: '#ff5fc1' },
  { day: 5, key: 'city', visual: `${B}universe/world-threeD.webp`, to: '/studio/asset3d', color: '#3fb8ff' },
  { day: 6, key: 'audio', visual: `${B}universe/world-audio.webp`, to: '/studio/audio', color: '#b45cff' },
  { day: 7, key: 'voice', visual: `${B}universe/character-turntable.webp`, to: '/studio/audio', color: '#9ff3ff' },
  { day: 8, key: 'website', visual: `${B}universe/world-web.webp`, to: '/website-builder', color: '#38a8ff' },
  { day: 9, key: 'image', visual: `${B}launch/studio-campaign-700.webp`, to: '/studio', color: '#ff7ad9' },
  { day: 10, key: 'agents', visual: `${B}hero/core-planet.webp`, to: '/developers', color: '#ffd36b' },
  { day: 11, key: 'mobile', visual: `${B}promo-poster.webp`, to: '/about', color: '#8fe8ff' },
  { day: 12, key: 'plans', visual: `${B}universe/planet-game.webp`, to: '/plus', color: '#f5c451' },
  { day: 13, key: 'community', visual: `${B}universe/world-character-stage.webp`, to: '/about', color: '#ff9ad5' },
  { day: 14, key: 'launch', visual: `${B}hero/s-emblem.webp`, to: '/dashboard', color: '#f5c451' },
];

/** Prefix a /public path with Vite's base (the Pages demo is served under /<repo>/). */
export function publicUrl(path: string): string {
  // The build already rewrites absolute public paths to the base (vite.config.ts), so never prefix twice.
  const base = (env().BASE_URL || '/').replace(/\/$/, '');
  if (!base || path.startsWith(`${base}/`)) return path;
  return `${base}${path}`;
}
