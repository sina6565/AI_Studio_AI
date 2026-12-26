import type { InstalledAdSdks } from './adBoot';

/**
 * The ad SDK modules this build ships. The Expo managed build bundles none; a
 * development/store build imports them here, e.g.
 *   import * as Tapsell from '@react-native-tapsell-mediation/tapsell';
 *   export const installedAdSdks: InstalledAdSdks = { tapsellMediation: Tapsell };
 */
export const installedAdSdks: InstalledAdSdks = {};
