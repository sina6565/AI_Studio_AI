import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { creditsApi, errorCode, notifyCreditsChanged, type PlusFeature } from '../../services/credits';
import { FEATURE_WORLD, usePlan } from './usePlan';
import { WORLDS } from '../cinematic/worlds';
import './plus.css';

/**
 * Plus gate for a builder route. Entitled users (Plus, an active feature pass,
 * or gating switched off) see the page; everyone else lands on a cinematic
 * locked world with three ways in: buy Plus, spend credits on a pass, or
 * watch rewarded ads for the credits.
 */
export function PlusGate({ feature, children }: { feature: PlusFeature; children: React.ReactNode }) {
  const state = usePlan();
  if (state.loading) return <div className="plus-gate-wait" aria-busy="true" />;
  if (state.entitled(feature)) return <>{children}</>;
  return <PlusLocked feature={feature} onUnlocked={state.refresh} cost={state.info?.featurePass?.costCredits} hours={state.info?.featurePass?.hours} passEnabled={state.info?.featurePass?.enabled !== false} />;
}

export function PlusLocked({ feature, onUnlocked, cost = 30, hours = 24, passEnabled = true }: {
  feature: PlusFeature;
  onUnlocked: () => Promise<void> | void;
  cost?: number;
  hours?: number;
  passEnabled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const fa = i18n.language.startsWith('fa');
  const world = WORLDS.find((w) => w.key === FEATURE_WORLD[feature]) ?? WORLDS[0];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fmt = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US');
  const raw = t('plusLock.perks', { returnObjects: true });
  const perks = Array.isArray(raw) ? (raw as string[]) : [];

  const buyPass = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await creditsApi.buyPass(feature);
      notifyCreditsChanged(res.balance);
      await onUnlocked();
    } catch (e) {
      setError(errorCode(e) === 'INSUFFICIENT_CREDITS' ? t('plusLock.notEnough', { cost: fmt(cost) }) : t('monetization.errors.generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`plus-lock plus-lock-${world.key}`} style={{ ['--wc' as string]: world.color, ['--wa' as string]: world.accent } as React.CSSProperties} aria-labelledby="plus-lock-title" data-testid="plus-lock">
      <div className="plus-lock-scene" aria-hidden="true">
        <img src={world.scene} alt="" />
        <span className="plus-lock-shade" />
        <span className="plus-lock-grain" />
      </div>
      <div className="plus-lock-card">
        <div className="plus-lock-emblem" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="64" height="64">
            <circle cx="32" cy="32" r="30" className="plus-lock-ring" />
            <path d="M22 29v-6a10 10 0 0 1 20 0v6" className="plus-lock-shackle" />
            <rect x="17" y="29" width="30" height="22" rx="5" className="plus-lock-body" />
            <circle cx="32" cy="39" r="3" className="plus-lock-key" />
          </svg>
        </div>
        <span className="plus-lock-kicker">{t('plusLock.kicker')}</span>
        <h1 id="plus-lock-title">{t(`plusLock.features.${feature}.title`)}</h1>
        <p className="plus-lock-sub">{t(`plusLock.features.${feature}.body`)}</p>
        <ul className="plus-lock-perks">
          {perks.map((p) => <li key={p}>{p}</li>)}
        </ul>
        <div className="plus-lock-actions">
          <Link className="plus-lock-primary" to="/plus" data-testid="plus-lock-upgrade">{t('plusLock.upgrade')}</Link>
          {passEnabled && (
            <button type="button" className="plus-lock-secondary" onClick={buyPass} disabled={busy} data-testid="plus-lock-pass">
              {t('plusLock.pass', { cost: fmt(cost), hours: fmt(hours) })}
            </button>
          )}
          <button type="button" className="plus-lock-ghost" onClick={() => navigate(`/earn-credits?unlock=${feature}`)} data-testid="plus-lock-ads">
            {t('plusLock.watchAds')}
          </button>
        </div>
        {error && <p className="plus-lock-error" role="alert">{error}</p>}
        <p className="plus-lock-note">{t('plusLock.note')}</p>
      </div>
    </section>
  );
}

export default PlusGate;
