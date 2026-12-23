import type { GuideTopicId } from '../guide';
import type { WorldId } from '../worlds';

/**
 * Root stack. Home is the first screen whether or not the user is signed in.
 * Home and World exist in both the signed-out and signed-in stacks, so when a
 * signed-out user opens Auth from a builder and signs in, React Navigation
 * drops only the Auth route and the user lands back on the same builder.
 */
export type RootStackParamList = {
  /** Cinematic first-run screen, shown once per install before Home. */
  Welcome: undefined;
  Home: undefined;
  /** `mode` picks a creator mode in the Video / Audio / Character / 3D worlds (e.g. 'voice'). */
  World: { world: WorldId; prompt?: string; mode?: string };
  /** SINA, the studio guide; `topic` opens it on one feature. */
  Guide: { topic?: GuideTopicId } | undefined;
  Auth: { mode?: 'login' | 'register' } | undefined;
  /** Reward hall: rewarded ads for credits, credit passes to Plus worlds. */
  Earn: { unlock?: 'website_build' | 'game_build' | 'character_3d' | 'asset_3d' } | undefined;
  /** SINA Plus: plans, New Year promo, monthly quotas, Plus-only features. */
  Plus: undefined;
  Main: { screen?: 'Dashboard' | 'Studio' | 'Jobs' | 'Projects' } | undefined;
};
