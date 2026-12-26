/**
 * SINA monetization policy: the single source of truth for WHO may run WHAT.
 *
 * Owner rule (2026-12-23 23:30 Tehran):
 *  - Plus-only: the website builder, the game builder and the 3D character.
 *    Free users cannot run them (no credit price, no ad unlock).
 *  - Everything else (images, music, TTS, 3D assets, motion graphics,
 *    storyboards, text, ...) is free to use with credits; free users earn
 *    credits by watching rewarded ads.
 *  - VIDEO: every video generation needs a fresh, server-verified rewarded-ad
 *    view first. Not optional, even when the user has credits.
 *
 * Assumptions (Hark, to be confirmed by the owner, see docs/MONETIZATION.md):
 *  - Plus subscribers (and admins) skip the video ad (VIDEO_AD_GATE_EXEMPT_PLUS=true).
 *  - The Android APK export stays Plus-only: it exports a game made with the
 *    (Plus-only) game builder, so it is part of the game builder, not a
 *    separate product. It is enforced as its own gate but never listed as a
 *    separate Plus feature on the pricing page.
 *  - The mandatory video ad unlocks one video and pays no credits.
 *
 * Every gate here is enforced on the server (Orchestrator.createJob via
 * jobBilling.beforeJobCreate, plus the few routes that do work without a job).
 * Web and mobile only mirror it for copy and badges.
 */

import { JobType } from '../types';

/** A gated capability. `asset_3d` is kept for old clients/tests; it is free now. */
export type Feature = 'website_build' | 'game_build' | 'asset_3d' | 'character_3d' | 'apk_export';

/** What the pricing page / Plus teaser lists as Plus-only: exactly these three. */
export const PLUS_ONLY_FEATURES = ['website_build', 'game_build', 'character_3d'] as const;
export type PlusOnlyFeature = (typeof PLUS_ONLY_FEATURES)[number];

/** Every capability the server locks to Plus (the three above + the APK export of a game). */
export const PLUS_LOCKED_FEATURES: readonly Feature[] = [...PLUS_ONLY_FEATURES, 'apk_export'];

/** Which Plus-only feature a sub-feature belongs to (for copy: "part of the game builder"). */
export const PLUS_FEATURE_PARENT: Partial<Record<Feature, PlusOnlyFeature>> = { apk_export: 'game_build' };

/** Job types that need a fresh rewarded-ad view before each run (free users). */
export const AD_GATED_JOB_TYPES: readonly string[] = [JobType.VIDEO_GENERATION];

/** Ad placement a client must start the ad with to unlock one job of `jobType`. */
export const adGatePlacement = (jobType: string): string => `gate:${jobType}`;
export const isAdGatePlacement = (placement: string | undefined): boolean => String(placement || '').startsWith('gate:');
export const jobTypeForGatePlacement = (placement: string): string | null =>
  isAdGatePlacement(placement) ? placement.slice('gate:'.length) : null;

/** Free (credit) features, for docs and the policy endpoint. Video is free + ad-gated. */
export const FREE_CREDIT_JOB_TYPES: readonly string[] = [
  JobType.TEXT_GENERATION,
  JobType.IMAGE_GENERATION,
  JobType.AUDIO_GENERATION,
  JobType.TEXT_TO_SPEECH,
  JobType.ASSET_3D_GENERATION,
  JobType.ANIMATION_GENERATION,
  JobType.VIDEO_GENERATION,
];

/** Which Plus-locked feature, if any, a job type belongs to. null = free (credits). */
export function featureForJobType(jobType: string): Feature | null {
  switch (jobType) {
    case JobType.WEBSITE_BUILD:
      return 'website_build';
    case JobType.GAME_BUILD:
    case JobType.GAME_EDIT:
    case JobType.GAME_CREATION:
    case JobType.GAME_3D_BUILD:
    case JobType.GAME_3D_PREVIEW:
      return 'game_build';
    case JobType.CHARACTER_GENERATION:
      return 'character_3d';
    default:
      // 3D assets, images, music, TTS, motion graphics, video, text: free with credits.
      return null;
  }
}

/**
 * Purpose marker a client sends with a 3D-asset job when the GLB is a 3D
 * CHARACTER (mobile CHARACTER world, "3D figure" mode). The 3D pipeline is the
 * same as for free 3D assets, so the server can only tell them apart by this
 * flag: with `purpose: "character"` the job is the Plus-only 3D character.
 */
export const CHARACTER_PURPOSE = 'character';

export const isCharacterPurpose = (input: unknown): boolean =>
  Boolean(input && typeof input === 'object' && (input as Record<string, unknown>).purpose === CHARACTER_PURPOSE);

/** featureForJobType plus the input-level 3D-character marker on 3D-asset jobs. */
export function featureForJob(jobType: string, input?: unknown): Feature | null {
  if (jobType === JobType.ASSET_3D_GENERATION && isCharacterPurpose(input)) return 'character_3d';
  return featureForJobType(jobType);
}

export const isPlusLocked = (feature: unknown): feature is Feature =>
  typeof feature === 'string' && (PLUS_LOCKED_FEATURES as readonly string[]).includes(feature);

export const requiresAdGate = (jobType: string): boolean => AD_GATED_JOB_TYPES.includes(jobType);

/** Public, flag-free description of the policy (GET /api/v1/plans/policy). */
export function policyView(flags: { plusGatingEnabled: boolean; adGateEnabled: boolean; adGateExemptPlus: boolean; creditsEnforced: boolean }) {
  return {
    plusOnly: [...PLUS_ONLY_FEATURES],
    plusLocked: [...PLUS_LOCKED_FEATURES],
    plusFeatureParent: { ...PLUS_FEATURE_PARENT },
    freeWithCredits: [...FREE_CREDIT_JOB_TYPES],
    adGated: AD_GATED_JOB_TYPES.map((jobType) => ({ jobType, placement: adGatePlacement(jobType) })),
    flags,
  };
}
