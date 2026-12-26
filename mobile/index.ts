import { registerRootComponent } from 'expo';
import Constants from 'expo-constants';

import App from './src/App';
import { bootAdSdks } from './src/adBoot';
import { installedAdSdks } from './src/adSdkModules';

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | null | undefined>;
bootAdSdks(installedAdSdks, { tapsellZoneId: extra.tapsellZoneId, admobRewardedUnit: extra.admobRewardedUnit });

// registerRootComponent calls AppRegistry.registerComponent('main', () => App)
// and makes sure the environment is set up for both Expo Go and native builds.
registerRootComponent(App);
