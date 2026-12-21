import type { FC } from 'react';
import type { OrbitUniverseProps } from '../../flagship/orbitTypes';

/**
 * Type-level shim for the flagship WebGL universe, seen by the main TypeScript
 * program (same reason as HeroScene.shim.d.ts: R3F's global JSX elements plus
 * MUI's sx types overflow the checker). The real scene is type-checked by
 * tsconfig.universe.json.
 */
declare const OrbitUniverse: FC<OrbitUniverseProps>;

export default OrbitUniverse;
