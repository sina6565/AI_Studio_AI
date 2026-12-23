import type { ImageSourcePropType } from 'react-native';
import type { WorldId } from './worlds';

/**
 * Artwork shared with the web landing (frontend/public/brand/universe and
 * /brand/logo), resized for phones by scripts/build-cosmos-assets.py.
 */
export const COSMOS_ART = {
  backdrop: require('../assets/cosmos/backdrop.webp') as ImageSourcePropType,
  horizon: require('../assets/cosmos/horizon.webp') as ImageSourcePropType,
  /** The golden core planet (no film strip), shared with the web hero (owner, 2026-12-19). */
  corePlanet: require('../assets/cosmos/core-planet.webp') as ImageSourcePropType,
  /** Official black-chrome S with gold glow and the gold film reel at its centre (sits ON the core planet). */
  sMark: require('../assets/cosmos/s-mark.webp') as ImageSourcePropType,
  /** Official logo: the black-chrome S with a gold glow (owner, 2026-12-14). */
  brandMark: require('../assets/cosmos/brand-mark.webp') as ImageSourcePropType,
};

/** Horizon artwork aspect (width / height), so it keeps its curve at any width. */
export const HORIZON_ASPECT = 900 / 123;
/** Brand mark aspect (width / height). */
export const MARK_ASPECT = 182 / 200;
/** S mark aspect (width / height), s-mark.webp is 330×363. */
export const S_MARK_ASPECT = 466 / 512;

/** The six illustrated planets (transparent, round). */
export const PLANET_ART: Record<WorldId, ImageSourcePropType> = {
  game: require('../assets/cosmos/planet-game.webp'),
  web: require('../assets/cosmos/planet-web.webp'),
  video: require('../assets/cosmos/planet-video.webp'),
  audio: require('../assets/cosmos/planet-audio.webp'),
  character: require('../assets/cosmos/planet-character.webp'),
  threeD: require('../assets/cosmos/planet-threeD.webp'),
};

/** The world each planet opens into (tall scene art). */
export const WORLD_ART: Record<WorldId, ImageSourcePropType> = {
  game: require('../assets/cosmos/world-game.webp'),
  web: require('../assets/cosmos/world-web.webp'),
  video: require('../assets/cosmos/world-video.webp'),
  audio: require('../assets/cosmos/world-audio.webp'),
  character: require('../assets/cosmos/world-character.webp'),
  threeD: require('../assets/cosmos/world-threeD.webp'),
};

/** CHARACTER world scene without the painted heroine: she stands on the platform as the turning 3D figure (owner, 2026-12-19: head never cut off). */
export const CHARACTER_STAGE_ART: ImageSourcePropType = require('../assets/cosmos/world-character-stage.webp');
