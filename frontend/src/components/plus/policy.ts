/**
 * Who may run what: the web copy of backend/src/monetization/policy.ts and the
 * free-feature credit prices in backend/src/monetization/config.ts
 * (DEFAULT_JOB_COSTS). The server enforces every gate; this file only drives
 * badges and copy. policy.test.ts fails when the two drift apart.
 *
 * Owner rule (2026-12-23): Plus-only = website builder, game builder,
 * 3D character. Everything else is free with credits (earned by watching
 * rewarded ads). Video needs a rewarded ad before each generation.
 */

/** Exactly what the pricing page and the Plus teaser list as Plus-only. */
export const PLUS_ONLY_FEATURES = ['website_build', 'game_build', 'character_3d'] as const;
export type PlusOnlyFeature = (typeof PLUS_ONLY_FEATURES)[number];

/** Worlds whose builder is Plus-only (gold "Plus" badge). */
export const PLUS_WORLDS = { web: 'website_build', game: 'game_build', character: 'character_3d' } as const;
export const isPlusWorld = (key: string): key is keyof typeof PLUS_WORLDS => Object.prototype.hasOwnProperty.call(PLUS_WORLDS, key);

/** Job types that need a rewarded-ad view before each run (free users). */
export const AD_GATED_JOB_TYPES = ['video_generation'] as const;
export const adGatePlacement = (jobType: string): string => `gate:${jobType}`;

/** Credits each free feature costs (server defaults; operators can change them). */
export const FREE_FEATURE_CREDITS: Record<string, number> = {
  text_generation: 1,
  image_generation: 2,
  text_to_speech: 1,
  audio_generation: 3,
  animation_generation: 5,
  video_generation: 10,
  asset_3d_generation: 5,
};
