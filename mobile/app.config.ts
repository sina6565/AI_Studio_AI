import type { ExpoConfig, ConfigContext } from 'expo/config';

/**
 * Expo app config. Values that change per environment come from env vars so
 * the same source builds local, staging and production APKs.
 *
 * - EXPO_PUBLIC_API_URL: backend base URL including the /api prefix, e.g.
 *   https://sina-ai-studio-staging.onrender.com/api . Inlined at bundle time.
 * - APP_VARIANT: "development" | "staging" | "production" (defaults to development).
 */
const variant = process.env.APP_VARIANT ?? 'development';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: variant === 'production' ? 'SINA AI STUDIO' : `SINA AI STUDIO (${variant})`,
  slug: 'sina-ai-studio',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#05070F',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.sinaaistudio.app',
  },
  android: {
    package: 'com.sinaaistudio.app',
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: '#05070F',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  extra: {
    appVariant: variant,
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? null,
  },
});
