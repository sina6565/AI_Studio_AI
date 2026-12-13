import type { FC } from 'react';

/**
 * Type-level shim for the WebGL cosmos (same reason as universe/HeroScene.shim):
 * R3F's global JSX element augmentation trips MUI's complex prop types (TS2590)
 * in the main program. The real scene is type-checked by tsconfig.universe.json.
 */
declare const CosmosScene: FC<{ mobile: boolean; labels?: string[]; onReady?: () => void }>;
export default CosmosScene;
