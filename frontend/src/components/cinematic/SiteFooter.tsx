import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import BrandMark from '../../brand/BrandMark';
import { FOOTER_ITEMS, type FooterItem } from '../legal/legalDocs';
import LegalModal from '../legal/LegalModal';
import { Community } from './LandingParts';
import '../legal/legal.css';

/**
 * Site footer (v3): brand, Company (contact, product introduction, partners,
 * investment) and Legal (privacy, terms). Every item opens a readable glass
 * modal; privacy and terms also have full pages.
 */
export function SiteFooter({ id, showCommunity = true }: { id?: string; showCommunity?: boolean }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState<FooterItem | null>(null);
  const fa = i18n.language.startsWith('fa');
  const year = fa ? new Date().getFullYear().toLocaleString('fa-IR', { useGrouping: false }) : new Date().getFullYear();
  return (
    <footer className={`sf ${fa ? 'is-fa' : ''}`} id={id} data-testid="site-footer">
      <div className="sf-grid">
        <div className="sf-brand">
          <BrandMark variant="lockup" size={150} title="SINA AI STUDIO — Safarpour" />
          <span className="sf-tag">{t('cine.footer.tagline')}</span>
          <p>{t('cine.footer.about')}</p>
          {showCommunity && <Community />}
        </div>
        {FOOTER_ITEMS.map((col) => (
          <nav key={col.col} className="sf-col" aria-label={t(`cine.footer.cols.${col.col}`)}>
            <h3>{t(`cine.footer.cols.${col.col}`)}</h3>
            <ul>
              {col.items.map((k) => (
                <li key={k}>
                  <button type="button" className="sf-link" onClick={() => setOpen(k)} aria-haspopup="dialog" data-testid={`footer-${k}`}>
                    <span className="sf-dot" aria-hidden="true" />
                    {t(`cine.footer.links.${k}`)}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="sf-bottom">
        <small>{t('cine.footer.rights', { year })}</small>
        <small>{t('cine.footer.by')}</small>
      </div>
      <LegalModal item={open} onClose={() => setOpen(null)} />
    </footer>
  );
}

export default SiteFooter;
