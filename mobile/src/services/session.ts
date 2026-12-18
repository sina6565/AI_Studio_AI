/**
 * Keeps the sign-in token across app restarts in the OS keystore
 * (expo-secure-store: Android Keystore / iOS Keychain, MIT, free).
 * Never AsyncStorage, never logs. Where the native module is missing
 * (tests, web preview) every call is a quiet no-op: the token then lives
 * only in memory, as before.
 */
const KEY = 'sina.auth.token';

type Store = {
  getItemAsync: (k: string) => Promise<string | null>;
  setItemAsync: (k: string, v: string) => Promise<void>;
  deleteItemAsync: (k: string) => Promise<void>;
};

function store(): Store | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-secure-store') as Partial<Store>;
    return mod && typeof mod.getItemAsync === 'function' ? (mod as Store) : null;
  } catch {
    return null;
  }
}

export async function loadSavedToken(): Promise<string | null> {
  try {
    const value = await store()?.getItemAsync(KEY);
    return value && value.length > 10 ? value : null;
  } catch {
    return null;
  }
}

export async function saveToken(token: string | null): Promise<void> {
  try {
    const s = store();
    if (!s) return;
    if (token) await s.setItemAsync(KEY, token);
    else await s.deleteItemAsync(KEY);
  } catch {
    // Keystore unavailable: stay signed in for this session only.
  }
}

export const SESSION_KEY = KEY;
