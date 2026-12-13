import type { ImageSourcePropType } from 'react-native';
import type { WorldId } from './worlds';

/**
 * Artwork shared with the web landing, prepared for mobile by
 * scripts/build-cosmos-assets.py (see that file for the sources).
 */
export const COSMOS_ART = {
  backdrop: require('../assets/cosmos/backdrop.webp') as ImageSourcePropType,
  horizon: require('../assets/cosmos/horizon.webp') as ImageSourcePropType,
  core: require('../assets/cosmos/core.webp') as ImageSourcePropType,
  markGold: require('../assets/cosmos/mark-gold.webp') as ImageSourcePropType,
};

/** Horizon artwork aspect (width / height), so it keeps its curve at any width. */
export const HORIZON_ASPECT = 900 / 123;
/** Gold mark aspect (width / height). */
export const MARK_ASPECT = 192 / 195;

export const PLANET_ART: Record<WorldId, ImageSourcePropType> = {
  game: require('../assets/cosmos/planet-game.webp'),
  web: require('../assets/cosmos/planet-web.webp'),
  video: require('../assets/cosmos/planet-video.webp'),
  audio: require('../assets/cosmos/planet-audio.webp'),
  character: require('../assets/cosmos/planet-character.webp'),
  threeD: require('../assets/cosmos/planet-threeD.webp'),
};
