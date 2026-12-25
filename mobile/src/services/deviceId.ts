/**
 * Stable per-install id for anti-abuse limits (docs/ANTI_ABUSE.md).
 *
 * A random id made on first launch and kept in the OS keystore
 * (expo-secure-store), sent as `X-Device-Id`. It is not a hardware id and
 * carries no personal data; the server stores only a keyed hash of it.
 * Where the keystore is missing (tests, web preview) the id lives in memory.
 */
const KEY = 'sina.device.id';

type Store = {
  getItemAsync: (k: string) => Promise<string | null>;
  setItemAsync: (k: string, v: string) => Promise<void>;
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

export function makeDeviceId(): string {
  const bytes = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

let cached: Promise<string> | null = null;

export function getDeviceId(): Promise<string> {
  if (!cached) {
    cached = (async () => {
      const s = store();
      try {
        const saved = await s?.getItemAsync(KEY);
        if (saved && /^[A-Za-z0-9_-]{16,128}$/.test(saved)) return saved;
      } catch {
        // fall through to a new id
      }
      const id = makeDeviceId();
      try { await s?.setItemAsync(KEY, id); } catch { /* memory only */ }
      return id;
    })();
  }
  return cached;
}

/** Tests only. */
export function resetDeviceIdCache(): void { cached = null; }
