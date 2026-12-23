import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from '../brand/Icons';

export const TIERS = ['free', 'plus', 'earn'] as const;
type Tier = (typeof TIERS)[number];
const ROUTES: Record<Tier, string> = { free: '/login?mode=signup', plus: '/plus', earn: '/earn-credits' };

/** Free · Plus · Earn credits, as glass plates. No invented prices: Plus links to the live checkout. */
export function Pricing() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="gl-price-grid">
      {TIERS.map((k, i) => {
        const perks = t(`glass.pricing.${k}.perks`, { returnObjects: true }) as string[];
        return (
          <article key={k} className={`gl-price glass gl-price-${k} ${k === 'plus' ? 'glass-rim' : ''}`} data-gl-reveal style={{ ['--i' as string]: i }}>
            <span className="glass-sheen" aria-hidden="true" />
            {k === 'plus' && <span className="gl-price-flag">{t('glass.pricing.plus.flag')}</span>}
            <span className="gl-eyebrow">{t(`glass.pricing.${k}.kicker`)}</span>
            <h3>{t(`glass.pricing.${k}.title`)}</h3>
            <p className="gl-price-lead">{t(`glass.pricing.${k}.lead`)}</p>
            <ul>
              {Array.isArray(perks) && perks.map((p) => (
                <li key={p}><span className="gl-tick" aria-hidden="true" />{p}</li>
              ))}
            </ul>
            <button type="button" className={k === 'plus' ? 'gl-btn-gold' : 'gl-btn-glass'} onClick={() => navigate(ROUTES[k])}>
              <span>{t(`glass.pricing.${k}.cta`)}</span>
              <Icon name="chevron" size={15} className="gl-flip" />
            </button>
          </article>
        );
      })}
    </div>
  );
}

export default Pricing;
