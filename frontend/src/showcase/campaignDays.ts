/**
 * Daily drops (owner, 2026-12-21): each campaign day publishes 2 short films or
 * teasers, a few text posts and images — the same teasers go to social media.
 * The content lives in src/content/campaign-days.json so new teasers are added
 * without code; a film with src null shows its poster as "teaser coming".
 */
import data from '../content/campaign-days.json';
import type { Bi } from './worldShowcase';

export interface DropFilm { id: string; title: Bi; poster: string; src: string | null; seconds?: number; brief?: string }
export interface DropDay {
  day: number; date: string; key: string; worlds: string[]; title: Bi;
  films: DropFilm[]; posts: Bi[]; images: { src: string; alt: Bi }[]; partner: Bi;
}
export const DROP_DAYS: DropDay[] = (data as { days: DropDay[] }).days;
export const HASHTAGS: string[] = (data as { hashtags: string[] }).hashtags;

/** Days already published (≤ today), newest first, optionally only those tagged for a world. */
export function publishedDays(today: number, world?: string, days: DropDay[] = DROP_DAYS): DropDay[] {
  return days.filter((d) => d.day <= today && (!world || d.worlds.includes(world))).sort((a, b) => b.day - a.day);
}

/** The next day tagged for a world that is not out yet. */
export function nextDayFor(today: number, world: string, days: DropDay[] = DROP_DAYS): DropDay | undefined {
  return days.filter((d) => d.day > today && d.worlds.includes(world)).sort((a, b) => a.day - b.day)[0];
}
