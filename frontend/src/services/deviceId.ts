/**
 * Per-browser install id for anti-abuse limits (docs/ANTI_ABUSE.md): a random
 * UUID kept in localStorage and sent as `X-Device-Id`. Not a fingerprint and
 * not personal data; the server stores only a keyed hash of it. Clearing site
 * data makes a new one, so the server treats it as a soft signal only.
 */
const KEY = 'sina.device.id';

function randomId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

let memoryId: string | null = null;

export function getDeviceId(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && /^[A-Za-z0-9_-]{16,128}$/.test(saved)) return saved;
    const id = randomId();
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    if (!memoryId) memoryId = randomId();
    return memoryId;
  }
}
