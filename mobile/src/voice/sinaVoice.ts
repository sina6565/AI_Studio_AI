/**
 * SINA's voice (owner, 2026-12-19): the guide robot introduces itself and
 * reads its short answers aloud with the phone's OWN text-to-speech engine
 * (expo-speech → Android TextToSpeech / iOS AVSpeechSynthesizer). Free, on
 * device, no network, and no voice-licence question (unlike Piper "amir").
 *
 * - Persian uses a fa-IR voice when the phone has one; otherwise SINA speaks
 *   its English line instead of mispronouncing Persian (the text stays Persian).
 * - Never speaks unless the user turned sound on or tapped "Hear SINA".
 * - expo-speech is required lazily: tests, web and old builds stay silent.
 */
type SpeechMod = {
  speak: (text: string, options?: { language?: string; pitch?: number; rate?: number; voice?: string; onDone?: () => void; onStopped?: () => void; onError?: () => void }) => void;
  stop: () => Promise<void> | void;
  getAvailableVoicesAsync?: () => Promise<{ identifier: string; language: string; quality?: string }[]>;
};

let mod: SpeechMod | null | undefined;
function speech(): SpeechMod | null {
  if (mod !== undefined) return mod;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require('expo-speech') as Partial<SpeechMod>;
    mod = m && typeof m.speak === 'function' ? (m as SpeechMod) : null;
  } catch {
    mod = null;
  }
  return mod;
}

/** Test hook. */
export function __setSpeechModule(m: SpeechMod | null | undefined): void {
  mod = m;
  voiceCache = {};
}

let voiceCache: Partial<Record<'en' | 'fa', string | null>> = {};

/** Best installed voice for a language ('fa' → fa-IR / fa), or null when the phone has none. */
export async function voiceFor(lang: 'en' | 'fa'): Promise<string | null> {
  if (lang in voiceCache) return voiceCache[lang] ?? null;
  const m = speech();
  let found: string | null = null;
  try {
    const voices = (await m?.getAvailableVoicesAsync?.()) ?? [];
    const prefix = lang === 'fa' ? 'fa' : 'en';
    const list = voices.filter((v) => String(v.language || '').toLowerCase().replace('_', '-').startsWith(prefix));
    const best = list.find((v) => v.quality === 'Enhanced') ?? list[0];
    found = best ? best.identifier : null;
    // Without a voice list (some engines), assume English exists and Persian does not.
    if (!voices.length) found = lang === 'en' ? '' : null;
  } catch {
    found = lang === 'en' ? '' : null;
  }
  voiceCache[lang] = found;
  return found;
}

export function canSpeak(): boolean {
  return speech() !== null;
}

/**
 * Speak a line. `fallbackEn` is spoken when the phone has no Persian voice.
 * Resolves true when speech started.
 */
export async function speakSina(text: string, lang: 'en' | 'fa', fallbackEn?: string, onDone?: () => void): Promise<boolean> {
  const m = speech();
  if (!m || !text.trim()) return false;
  await stopSina();
  let useLang = lang;
  let line = text;
  let voice = await voiceFor(lang);
  if (lang === 'fa' && voice === null) {
    if (!fallbackEn) return false;
    useLang = 'en';
    line = fallbackEn;
    voice = await voiceFor('en');
  }
  try {
    m.speak(line, {
      language: useLang === 'fa' ? 'fa-IR' : 'en-US',
      ...(voice ? { voice } : {}),
      pitch: 1.08,
      rate: useLang === 'fa' ? 0.95 : 0.98,
      onDone,
      onStopped: onDone,
      onError: onDone,
    });
    return true;
  } catch {
    return false;
  }
}

export async function stopSina(): Promise<void> {
  try {
    await speech()?.stop();
  } catch {
    /* ignore */
  }
}
