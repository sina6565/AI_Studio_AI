import AsyncStorage from '@react-native-async-storage/async-storage';

/** First-run flag: the cinematic Welcome screen plays once per install. */
export const WELCOME_KEY = '@sina-ai-studio/welcome-seen';

export async function hasSeenWelcome(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(WELCOME_KEY)) === '1';
  } catch {
    // Storage unavailable: never block the app behind the intro.
    return true;
  }
}

export async function markWelcomeSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(WELCOME_KEY, '1');
  } catch {
    /* best effort */
  }
}
