/**
 * Piper Persian (fa_IR) voice catalog.
 *
 * Every voice comes from https://huggingface.co/rhasspy/piper-voices, pinned to
 * one repository revision so a later retrain under the same file name (Piper
 * retrained many voices in late 2026) can never silently change what we serve.
 * Each .onnx file is verified against its SHA-256 after download.
 *
 * Licensing (see docs/TTS_PIPER.md for the full review, 2026-12-09):
 *  - `commercial`      model card license AND the whole fine-tuning chain permit
 *                      commercial use. Enabled by default.
 *  - `non_commercial`  the card says CC0, but the voice was fine-tuned (directly
 *                      or through another voice) from lessac, whose Blizzard 2013
 *                      recordings are non-commercial. Off unless
 *                      PIPER_ALLOW_NONCOMMERCIAL_VOICES=true (internal testing only).
 *  - `blocked`         no license / unreviewed chain. Never served, no flag unlocks it.
 */

export type PiperVoiceLicenseClass = 'commercial' | 'non_commercial' | 'blocked';

export interface PiperVoice {
  id: string;
  name: string;
  language: 'fa';
  locale: 'fa_IR';
  quality: 'medium';
  sampleRate: number;
  /** Path inside the piper-voices repo, without the extension. */
  repoPath: string;
  onnxBytes: number;
  onnxSha256: string;
  configSha256: string;
  datasetLicense: string;
  licenseClass: PiperVoiceLicenseClass;
  licenseNote: string;
  datasetUrl: string;
}

/** rhasspy/piper-voices commit the files below were reviewed and hashed at. */
export const PIPER_VOICES_REVISION = '7e394cbe8861b97c4b4bccbae60f2ce57dcd916f';
export const PIPER_VOICES_BASE_URL = 'https://huggingface.co/rhasspy/piper-voices/resolve';
export const DEFAULT_PIPER_VOICE = 'fa_IR-amir-medium';

export const PIPER_VOICES: readonly PiperVoice[] = [
  {
    id: 'fa_IR-amir-medium',
    name: 'Amir (male)',
    language: 'fa', locale: 'fa_IR', quality: 'medium', sampleRate: 22050,
    repoPath: 'fa/fa_IR/amir/medium/fa_IR-amir-medium',
    onnxBytes: 63221984,
    onnxSha256: 'e8c2f4c8381bec787bec81cedf6d0b32ddeb5eaeb136cc1c554014614eefe443',
    configSha256: 'fd8f253ea8b1233416d13fecc224ac72aede19e6eaf10a8ec9002dae46969130',
    datasetLicense: 'CC0 (Datacula)',
    licenseClass: 'commercial',
    licenseNote:
      'Model card: dataset CC0; fine-tuned from rdh (nl_BE, CC0), so the whole chain is CC0. '
      + 'Caveat: Piper maintainers keep it off their commercial-use list because the recordings are '
      + 'a podcast host\'s voice and the dataset does not document the speaker\'s consent.',
    datasetUrl: 'https://datacula.com/tts-databases',
  },
  {
    id: 'fa_IR-ganji-medium',
    name: 'Ganji',
    language: 'fa', locale: 'fa_IR', quality: 'medium', sampleRate: 22050,
    repoPath: 'fa/fa_IR/ganji/medium/fa_IR-ganji-medium',
    onnxBytes: 63516050,
    onnxSha256: '6a98504bb77dc2fd3a863c977d37e67a6a525fdf661917385d569a3ff78e6cae',
    configSha256: '9d3e0c0cf00156d8bf38fb7f96bdfbcb21911b37e062a328da0632e3c2cbc465',
    datasetLicense: 'CC0 (Datacula)',
    licenseClass: 'non_commercial',
    licenseNote: 'Card says CC0, but it was fine-tuned from the earlier amir voice, which descends from lessac (non-commercial).',
    datasetUrl: 'https://tts.datacula.com/',
  },
  {
    id: 'fa_IR-ganji_adabi-medium',
    name: 'Ganji Adabi',
    language: 'fa', locale: 'fa_IR', quality: 'medium', sampleRate: 22050,
    repoPath: 'fa/fa_IR/ganji_adabi/medium/fa_IR-ganji_adabi-medium',
    onnxBytes: 63516050,
    onnxSha256: 'e9073b41ae65759dcf95778e569c8f3780406dac99549436f6ab8e7d2336ed72',
    configSha256: 'aa430ceebaa7c96d9cd6b1e73231a393901cabb23a1b7f53e8d85178a5ae70c9',
    datasetLicense: 'CC0 (Datacula)',
    licenseClass: 'non_commercial',
    licenseNote: 'Card says CC0, but it was fine-tuned from ganji → earlier amir → lessac (non-commercial).',
    datasetUrl: 'https://tts.datacula.com/',
  },
  {
    id: 'fa_IR-reza_ibrahim-medium',
    name: 'Reza Ibrahim (fa/en)',
    language: 'fa', locale: 'fa_IR', quality: 'medium', sampleRate: 22050,
    repoPath: 'fa/fa_IR/reza_ibrahim/medium/fa_IR-reza_ibrahim-medium',
    onnxBytes: 63511038,
    onnxSha256: '99f0c31464a2120831ca87d079e10a9a2b3e426cc1ee662d80ff9042df15cd3c',
    configSha256: 'e9866c88c16245f8b8f4d0eaeaa6eab4f2e193db69a2ab4683d83fe78a30b6ca',
    datasetLicense: 'CC0 (Hedayatfar / Ibrahim Walk Quran audio)',
    licenseClass: 'non_commercial',
    licenseNote: 'Card says CC0, but the card itself says "Finetuned from U.S. English lessac voice" (non-commercial).',
    datasetUrl: 'https://huggingface.co/datasets/mah92/Hedayatfar-Persian-Quran-Audio-Dataset',
  },
  {
    id: 'fa_IR-gyro-medium',
    name: 'Gyro',
    language: 'fa', locale: 'fa_IR', quality: 'medium', sampleRate: 22050,
    repoPath: 'fa/fa_IR/gyro/medium/fa_IR-gyro-medium',
    onnxBytes: 63122309,
    onnxSha256: '37dfae43c82ee38ca9e6aac4ffef76a74d6b282ccbc397b27761f35d355c99ba',
    configSha256: '4cd0ca01824b460f490224e284f9b68ecf07f91f3c654ba3bce59d4eb7646082',
    datasetLicense: 'None stated ("See URL")',
    licenseClass: 'blocked',
    licenseNote: 'Card only says "See URL"; fine-tuned from the "Persian TTS Male vits" model, whose dataset has no documented license.',
    datasetUrl: 'https://github.com/gyroing',
  },
  {
    id: 'fa_IR-magnoliasis-medium',
    name: 'Magnoliasis',
    language: 'fa', locale: 'fa_IR', quality: 'medium', sampleRate: 22050,
    repoPath: 'fa/fa_IR/magnoliasis/medium/fa_IR-magnoliasis-medium',
    onnxBytes: 63221984,
    onnxSha256: '856025b3c16402e035daae3cd2a82ce36ad9c80f8a8f3d90fd101c6b6622cdec',
    configSha256: 'd0590f5e99b982dedd1c3c9fb6f68224651feea7a7b735612ff383ecd8f3f897',
    datasetLicense: 'None (Kaggle lists "Unknown")',
    licenseClass: 'blocked',
    licenseNote: 'Model card: "No one has granted any rights to use this voice."',
    datasetUrl: 'https://www.kaggle.com/datasets/magnoliasis/persian-tts-dataset',
  },
];

export function findPiperVoice(id: string | undefined): PiperVoice | undefined {
  if (!id) return undefined;
  const wanted = id.trim().toLowerCase();
  return PIPER_VOICES.find((voice) => {
    const short = voice.id.replace(/^fa_IR-/i, '').replace(/-medium$/i, '').toLowerCase();
    return voice.id.toLowerCase() === wanted || short === wanted;
  });
}

export function piperVoiceUrls(voice: PiperVoice, baseUrl = PIPER_VOICES_BASE_URL, revision = PIPER_VOICES_REVISION): { onnx: string; config: string } {
  const root = `${baseUrl.replace(/\/+$/, '')}/${revision}/${voice.repoPath}`;
  return { onnx: `${root}.onnx`, config: `${root}.onnx.json` };
}

/**
 * Voices this deployment may serve. PIPER_ALLOWED_VOICES (comma list) narrows it;
 * non-commercial voices need PIPER_ALLOW_NONCOMMERCIAL_VOICES=true; blocked voices
 * are never allowed.
 */
export function allowedPiperVoices(env: NodeJS.ProcessEnv = process.env): PiperVoice[] {
  const allowNonCommercial = env.PIPER_ALLOW_NONCOMMERCIAL_VOICES === 'true';
  const eligible = PIPER_VOICES.filter((voice) =>
    voice.licenseClass === 'commercial' || (allowNonCommercial && voice.licenseClass === 'non_commercial'));
  const list = (env.PIPER_ALLOWED_VOICES || '').split(',').map((v) => v.trim()).filter(Boolean);
  if (!list.length) return eligible;
  const wanted = new Set(list.map((v) => findPiperVoice(v)?.id).filter(Boolean) as string[]);
  return eligible.filter((voice) => wanted.has(voice.id));
}
