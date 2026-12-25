import React from 'react';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { actionsLocked, openGuestGate } from './guest';
import { CAMPAIGN_MODE } from '../launch/campaign';
import WorldShowcase from '../showcase/WorldShowcase';
import type { ShowcaseWorld } from '../showcase/worldShowcase';
import './explore.css';

/** Buttons and forms that would run something: they open the sign-up modal for guests. */
export const GUEST_ACTION_SELECTOR = '[data-guest-action]';

/**
 * Wraps a studio page while actions are locked (launch campaign: everyone;
 * otherwise signed-out visitors): a slim "explore mode" ribbon,
 * and every element marked data-guest-action opens the sign-up modal instead
 * of running. Otherwise the children are untouched.
 */
const ExploreMode: React.FC<{ children: React.ReactNode; campaign?: boolean; world?: ShowcaseWorld }> = ({ children, campaign = CAMPAIGN_MODE, world }) => {
  const { t } = useTranslation();
  if (!actionsLocked(apiClient.getToken(), campaign)) return <>{children}</>;
  const k = campaign ? 'explore.soonRibbon' : 'explore.ribbon';

  const intercept = (event: React.SyntheticEvent) => {
    const target = event.target as Element | null;
    if (!target?.closest?.(GUEST_ACTION_SELECTOR)) return;
    event.preventDefault();
    event.stopPropagation();
    openGuestGate();
  };

  return (
    <div className="gx-explore" data-testid="explore-mode" onClickCapture={intercept} onSubmitCapture={intercept}>
      <div className="gx-ribbon" role="note">
        <span className="gx-ribbon-dot" aria-hidden="true" />
        <span><strong>{t(`${k}.title`)}</strong> {t(`${k}.body`)}</span>
        <button type="button" className="gx-btn-gold gx-btn-sm" onClick={() => openGuestGate()} data-testid="explore-signup">{t(`${k}.cta`)}</button>
      </div>
      {/* Promo v2: the studio (prompt pill at the top) comes first, its real outputs after it. */}
      {children}
      {world && <WorldShowcase world={world} />}
    </div>
  );
};

export default ExploreMode;
