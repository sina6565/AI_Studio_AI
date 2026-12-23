import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import apiClient from '../../services/api';
import { creditsApi, errorCode, errorDetails, type AdProviderInfo } from '../../services/credits';
import { loadH5Ads, showRewardedH5 } from '../../services/h5Ads';
import { adGatePlacement } from './policy';

/**
 * Mandatory rewarded ad before an ad-gated job (video). The server decides
 * (GET /credits/policy + the caller's plan): when the gate is on and the user
 * is not exempt, `run()` plays one ad on placement `gate:<jobType>`, has the
 * server verify it, and resolves with the one-time token to send with the job.
 * Resolves `null` when no ad is needed, throws AdGateCancelled when the user
 * skipped or no ad could be shown.
 */

export class AdGateCancelled extends Error {
  constructor(public reason: 'skipped' | 'noAd') {
    super(reason);
    this.name = 'AdGateCancelled';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function pickWebProvider(providers: AdProviderInfo[]): AdProviderInfo | undefined {
  const web = providers.filter((p) => p.enabled && p.platforms.includes('web'));
  return web.find((p) => p.id === 'adsense-h5') || web.find((p) => p.id === 'dev-mock');
}

export interface AdGateState {
  /** null while unknown; true when this user must watch an ad first. */
  required: boolean | null;
  /** Seconds left on the development test ad, while it plays. */
  mockLeft: number | null;
  run: () => Promise<string | null>;
  skipMock: () => void;
}

export function useAdGate(jobType: string): AdGateState {
  const loggedIn = Boolean(apiClient.getToken());
  const [required, setRequired] = useState<boolean | null>(null);
  const [mockLeft, setMockLeft] = useState<number | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const policy = await creditsApi.policy();
        let need = Boolean(policy?.flags?.adGateEnabled);
        if (need && loggedIn && policy.flags.adGateExemptPlus) {
          const mine = await creditsApi.myPlan().catch(() => null);
          if (mine?.plan === 'plus') need = false;
        }
        if (alive) setRequired(need);
      } catch {
        // Unknown: the server still enforces it (403 AD_REQUIRED), the UI then offers the ad.
        if (alive) setRequired(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [loggedIn]);

  useEffect(() => {
    if (mockLeft === null) return undefined;
    const id = window.setTimeout(() => {
      if (mockLeft <= 1) {
        resolver.current?.(true);
        resolver.current = null;
        setMockLeft(null);
      } else {
        setMockLeft(mockLeft - 1);
      }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [mockLeft]);

  const skipMock = useCallback(() => {
    resolver.current?.(false);
    resolver.current = null;
    setMockLeft(null);
  }, []);

  const playAd = useCallback(async (): Promise<string> => {
    const { providers } = await creditsApi.providers();
    const provider = pickWebProvider(providers);
    if (!provider) throw new AdGateCancelled('noAd');
    if (provider.id === 'adsense-h5') {
      const cfg = provider.clientConfig || {};
      await loadH5Ads(String(cfg.clientId || ''), Boolean(cfg.testMode));
    }
    const session = await creditsApi.startAd(provider.id, adGatePlacement(jobType));
    const startedAt = Date.now();
    let payload: Record<string, unknown>;
    if (provider.id === 'dev-mock') {
      const ok = await new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setMockLeft(Math.max(1, session.minWatchSeconds));
      });
      if (!ok) throw new AdGateCancelled('skipped');
      payload = { mockCompleted: true };
    } else {
      const outcome = await showRewardedH5(adGatePlacement(jobType));
      if (outcome !== 'viewed') throw new AdGateCancelled(outcome === 'dismissed' ? 'skipped' : 'noAd');
      payload = { event: 'adViewed' };
    }
    const remaining = session.minWatchSeconds * 1000 - (Date.now() - startedAt);
    if (remaining > 0) await sleep(remaining + 250);
    let done;
    try {
      done = await creditsApi.completeAd(session.sessionId, session.nonce, payload);
    } catch (error) {
      if (errorCode(error) !== 'AD_TOO_EARLY') throw error;
      await sleep(Number(errorDetails(error)?.retryAfterSeconds || 1) * 1000 + 250);
      done = await creditsApi.completeAd(session.sessionId, session.nonce, payload);
    }
    return done.adGateToken || `${session.sessionId}.${session.nonce}`;
  }, [jobType]);

  const run = useCallback(async () => (required === false ? null : playAd()), [required, playAd]);
  return { required, mockLeft, run, skipMock };
}

/** Error code of a failed ad-gated job creation, or null. */
export function adGateErrorCode(error: unknown): string | null {
  const code = errorCode(error) || (error as { code?: string })?.code || null;
  return code && /^AD_(REQUIRED|GATE_)/.test(code) ? code : null;
}

/** The "Watch an ad to generate" step shown above an ad-gated action. */
export const AdGateNote: React.FC<{ gate: AdGateState }> = ({ gate }) => {
  const { t } = useTranslation();
  if (gate.required === false) return <p className="sx-muted ws-adgate is-exempt" data-testid="adgate-exempt">{t('monetization.adGate.exempt')}</p>;
  return (
    <div className="ws-adgate" data-testid="adgate-step">
      <p className="sx-label">{t('monetization.adGate.title')}</p>
      <p className="sx-muted">{t('monetization.adGate.lead')}</p>
      {gate.mockLeft !== null && (
        <p className="sx-badge" role="status" aria-live="polite">
          {t('monetization.adGate.watching', { left: gate.mockLeft })}{' '}
          <button type="button" className="sx-btn sx-btn-sm sx-btn-ghost" onClick={gate.skipMock} aria-label={t('monetization.adGate.skip')}>×</button>
        </p>
      )}
    </div>
  );
};
