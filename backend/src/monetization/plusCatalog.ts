/**
 * SINA Plus catalog: what the Plus section sells and what each build costs.
 *
 * Three builds cost credits for free users: games, websites and 3D
 * characters. These per-build CREDIT prices are still placeholders until Sina
 * decides them (pricingStatus = 'placeholder'); operators override them
 * without a code change:
 *
 *   PLUS_FEATURE_COSTS_JSON='{"game":10,"website":10,"character_3d":8,
 *                             "genres":{"slide_puzzle":6}}'
 *
 * The subscription plans themselves (prices, quotas, promo) are decided and
 * live in pricing.ts; `subscription` below is read from there.
 *
 * Game builds are priced per genre (all ten genres plus slide_puzzle); a genre
 * without its own price uses the base game price. Charging itself only happens
 * when CREDITS_ENFORCEMENT_ENABLED=true; the catalog is informational before that.
 */

import { JobType } from '../types';
import { GENRE_REGISTRY } from '../game/godot/genres/registry';
import { DEFAULT_JOB_COSTS, Feature, getMonetizationConfig } from './config';
import { getPlans } from './pricing';

export type PlusFeatureId = 'game' | 'website' | 'character_3d';

export interface PlusFeature {
  id: PlusFeatureId;
  /** Entitlement checked by the Plus gate. */
  entitlement: Feature;
  jobTypes: JobType[];
  credits: number;
  pricingStatus: 'placeholder' | 'decided';
}

export interface PlusCatalog {
  features: PlusFeature[];
  /** Credits per game build, by genre id. */
  gameGenres: Array<{ id: string; credits: number }>;
  subscription: {
    /** Plus Monthly list price (before any promo): toman and USD cents. */
    monthlyToman: number;
    monthlyUsdCents: number;
    pricingStatus: 'decided';
  };
  /** Shown to the owner/UI: the per-build credit prices still need Sina's decision. */
  needsOwnerDecision: boolean;
}

/** Base placeholder prices (credits). Same numbers the job table already used. */
const BASE_CREDITS: Record<PlusFeatureId, number> = {
  game: DEFAULT_JOB_COSTS[JobType.GAME_BUILD],
  website: DEFAULT_JOB_COSTS[JobType.WEBSITE_BUILD],
  character_3d: DEFAULT_JOB_COSTS[JobType.CHARACTER_GENERATION],
};

/**
 * Placeholder per-genre prices: simple 2D puzzles are cheaper than 3D builds.
 * Genres not listed use the base game price.
 */
const DEFAULT_GENRE_CREDITS: Record<string, number> = {
  quiz: 6,
  slide_puzzle: 6,
  memory_pairs: 6,
  match3: 8,
  arena3d: 10,
  runner3d: 10,
};

const ENTITLEMENT: Record<PlusFeatureId, Feature> = {
  game: 'game_build',
  website: 'website_build',
  character_3d: 'character_3d',
};

const JOB_TYPES: Record<PlusFeatureId, JobType[]> = {
  game: [JobType.GAME_BUILD, JobType.GAME_CREATION, JobType.GAME_3D_BUILD, JobType.GAME_3D_PREVIEW],
  website: [JobType.WEBSITE_BUILD],
  character_3d: [JobType.CHARACTER_GENERATION],
};

const validCredits = (v: unknown): number | undefined => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : undefined;
};

interface Overrides {
  features: Partial<Record<PlusFeatureId, number>>;
  genres: Record<string, number>;
}

function parseOverrides(raw: string | undefined, genreIds: Set<string>): Overrides {
  const out: Overrides = { features: {}, genres: {} };
  if (!raw) return out;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const id of Object.keys(BASE_CREDITS) as PlusFeatureId[]) {
      const c = validCredits(parsed[id]);
      if (c !== undefined) out.features[id] = c;
    }
    const g = parsed.genres;
    if (g && typeof g === 'object' && !Array.isArray(g)) {
      for (const [genre, value] of Object.entries(g as Record<string, unknown>)) {
        const c = validCredits(value);
        if (genreIds.has(genre) && c !== undefined) out.genres[genre] = c;
      }
    }
  } catch {
    // Malformed overrides are ignored; placeholders stay in force.
  }
  return out;
}

export function getPlusCatalog(env: NodeJS.ProcessEnv = process.env): PlusCatalog {
  const genreIds = GENRE_REGISTRY.map((g) => g.id as string);
  const overrides = parseOverrides(env.PLUS_FEATURE_COSTS_JSON, new Set(genreIds));
  const decided = (env.PLUS_PRICING_DECIDED || '').trim().toLowerCase() === 'true';
  const status = decided ? 'decided' : 'placeholder';
  const jobCosts = getMonetizationConfig(env).jobCosts;

  const features: PlusFeature[] = (Object.keys(BASE_CREDITS) as PlusFeatureId[]).map((id) => ({
    id,
    entitlement: ENTITLEMENT[id],
    jobTypes: JOB_TYPES[id],
    // Order of precedence: Plus override > CREDIT_COSTS_JSON for the main job type > placeholder.
    credits: overrides.features[id] ?? jobCosts[JOB_TYPES[id][0]] ?? BASE_CREDITS[id],
    pricingStatus: status,
  }));
  const monthly = getPlans(env).plus_monthly;
  const gameBase = features.find((f) => f.id === 'game')!.credits;
  const gameGenres = genreIds.map((id) => ({
    id,
    credits: overrides.genres[id] ?? (overrides.features.game !== undefined ? gameBase : DEFAULT_GENRE_CREDITS[id] ?? gameBase),
  }));

  return {
    features,
    gameGenres,
    subscription: {
      monthlyToman: monthly.priceToman,
      monthlyUsdCents: monthly.priceUsdCents,
      pricingStatus: 'decided',
    },
    needsOwnerDecision: !decided,
  };
}

/**
 * Credits a job costs, given its input. Game builds are priced by genre when
 * the input names a known one; every other job uses the job-type table.
 */
export function costForJob(jobType: string, input?: Record<string, unknown>, env: NodeJS.ProcessEnv = process.env): number {
  const cfg = getMonetizationConfig(env);
  const base = cfg.jobCosts[jobType] ?? 1;
  if (jobType !== JobType.GAME_BUILD && jobType !== JobType.GAME_CREATION) return base;
  const genre = typeof input?.genre === 'string' ? input.genre : undefined;
  if (!genre) return base;
  const hit = getPlusCatalog(env).gameGenres.find((g) => g.id === genre);
  return hit ? hit.credits : base;
}

export function plusFeature(id: string, env: NodeJS.ProcessEnv = process.env): PlusFeature | undefined {
  return getPlusCatalog(env).features.find((f) => f.id === id);
}
