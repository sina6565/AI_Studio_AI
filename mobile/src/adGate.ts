/**
 * Mandatory rewarded ad before each video (owner rule 2026-12-23; server:
 * backend/src/monetization/ads/adGate.ts). The server decides whether this
 * user needs one (GET /credits/policy + plan); when yes, one ad is played on
 * placement "gate:video_generation", verified by the server (client complete
 * or the AdMob SSV callback) and its one-time token goes with the video job.
 */
import api, { type AdProviderInfo } from './services/api';
import { pickAppProvider } from './monetization';
import { showNativeRewarded } from './nativeAds';

export const AD_GATED_JOB_TYPES = ['video_generation'] as const;
export const adGatePlacement = (jobType: string): string => `gate:${jobType}`;

export class AdGateCancelled extends Error {
  constructor(public reason: 'skipped' | 'noAd') {
    super(reason);
    this.name = 'AdGateCancelled';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** true when this user must watch an ad before a job of `jobType` (fails closed to "ad needed" only on a known policy). */
export async function adGateRequired(jobType: string): Promise<boolean> {
  if (!(AD_GATED_JOB_TYPES as readonly string[]).includes(jobType)) return false;
  const policy = await Promise.resolve().then(() => api.getMonetizationPolicy()).catch(() => null);
  if (!policy?.flags?.adGateEnabled) return false;
  if (policy.flags.adGateExemptPlus) {
    const mine = await Promise.resolve().then(() => api.getMyPlan()).catch(() => null);
    if (mine?.plan === 'plus') return false;
  }
  return true;
}

/**
 * Play one gate ad and return its one-time token. `runTestAd(seconds)` shows
 * the development test ad and resolves true when it ran to the end.
 */
export async function watchGateAd(
  jobType: string,
  runTestAd: (seconds: number) => Promise<boolean>,
  opts: { providers?: AdProviderInfo[]; pollMs?: number; pollTries?: number } = {},
): Promise<string> {
  const providers = opts.providers ?? (await api.getAdProviders()).providers;
  const provider = pickAppProvider(providers);
  if (!provider) throw new AdGateCancelled('noAd');
  const session = await api.startAd(provider.id, adGatePlacement(jobType));
  const started = Date.now();
  let payload: Record<string, unknown>;
  if (provider.id === 'dev-mock') {
    if (!(await runTestAd(Math.max(1, session.minWatchSeconds)))) throw new AdGateCancelled('skipped');
    payload = { mockCompleted: true };
  } else {
    const proof = await showNativeRewarded(provider.id);
    if (!proof) throw new AdGateCancelled('skipped');
    payload = proof;
  }
  const token = `${session.sessionId}.${session.nonce}`;
  if (provider.id === 'admob') {
    // AdMob is confirmed by Google's server callback, not by the app: wait for it.
    for (let i = 0; i < (opts.pollTries ?? 15); i += 1) {
      const s = await api.getAdSession(session.sessionId).catch(() => null);
      if (s?.status === 'completed') return token;
      if (s && s.status !== 'started' && s.status !== 'verifying') break;
      await sleep(opts.pollMs ?? 2000);
    }
    throw new AdGateCancelled('noAd');
  }
  const wait = session.minWatchSeconds * 1000 - (Date.now() - started);
  if (wait > 0) await sleep(wait + 250);
  const done = await api.completeAd(session.sessionId, session.nonce, payload);
  return done.adGateToken || token;
}

/** Server ad-gate error code of a failed job creation, or null. */
export function adGateErrorCode(e: unknown): string | null {
  const code = (e as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code;
  return code && /^AD_(REQUIRED|GATE_)/.test(code) ? code : null;
}
