import type { WorldId } from '../worlds';

/**
 * Root stack. Home is the first screen whether or not the user is signed in.
 * Home and World exist in both the signed-out and signed-in stacks, so when a
 * signed-out user opens Auth from a builder and signs in, React Navigation
 * drops only the Auth route and the user lands back on the same builder.
 */
export type RootStackParamList = {
  Home: undefined;
  World: { world: WorldId; prompt?: string };
  Auth: { mode?: 'login' | 'register' } | undefined;
  Main: { screen?: 'Dashboard' | 'Studio' | 'Jobs' | 'Projects' } | undefined;
};
