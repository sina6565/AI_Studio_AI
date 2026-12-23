import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatPrice } from './PricingTable';
import { STATIC_PROMO, staticPricing } from './staticPricing';
import RegionSwitch from './RegionSwitch';
import { currencyForRegion, usePricingRegion } from './region';
import './pricingTeaser.css';

/** Last day of the promo (end is exclusive), in Tehran, in the reader's language and calendar. */
function promoLastDay(fa: boolean): string {
  const last = new Date(new Date(STATIC_PROMO.end).getTime() - 1);
  return new Intl.DateTimeFormat(fa ? 'fa-IR-u-ca-persian' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tehran' }).format(last);
}

/** Small card: "From $5 / month", the launch discount, and a link to the full plans on /plus. */
const PricingTeaser: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { t, i18n } = useTranslation();
  const fa = i18n.language?.startsWith('fa');
  const [region, setRegion] = usePricingRegion(i18n.language);
  const pricing = staticPricing(fa ? 'fa' : 'en', new Date(), currencyForRegion(region));
  const monthly = pricing.plans.find((p) => p.id === 'plus_monthly')!.price;
  const fmt = (v: number) => formatPrice({ currency: monthly.currency, value: v }, Boolean(fa));
  return (
    <aside className={`pt-card ${className}`} dir={fa ? 'rtl' : 'ltr'} aria-labelledby="pt-title" data-testid="pricing-teaser">
      <span className="pt-kicker">{t('campaign.pricing.kicker')}</span>
      <h3 id="pt-title">{t('campaign.pricing.title')}</h3>
      <p className="pt-lead">{t('campaign.pricing.lead')}</p>
      <RegionSwitch value={region} onChange={setRegion} compact className="pt-region" />
      <p className="pt-price">
        <strong>{t('campaign.pricing.from', { price: fmt(monthly.amount) })}</strong>
        {monthly.discounted && <s>{t('campaign.pricing.was', { price: fmt(monthly.original) })}</s>}
      </p>
      {pricing.promo.active && <span className="pt-promo">✦ {t('campaign.pricing.promo', { date: promoLastDay(Boolean(fa)) })}</span>}
      <Link className="pt-cta" to="/plus" data-testid="pricing-teaser-cta">{t('campaign.pricing.cta')}</Link>
    </aside>
  );
};

export default PricingTeaser;
