import React from 'react';
import { useTranslation } from 'react-i18next';
import SiteLayout from './SiteLayout';
import ContactForm from './ContactForm';
import type { ContactTopic } from '../../components/legal/legalDocs';

const ICON: Record<ContactTopic, React.ReactNode> = {
  contact: <path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
  support: <path d="M12 3a8 8 0 0 0-8 8v4a2 2 0 0 0 2 2h1v-6H5a7 7 0 0 1 14 0h-2v6h1a2 2 0 0 0 2-2v-4a8 8 0 0 0-8-8zM12 21h3" />,
  investment: <path d="M4 19h16M6 16l4-5 3 3 5-7M15 7h3v3" />,
  developers: <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13 6l-2 12" />,
  partners: <path d="M7 12l3 3 7-7M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0" />,
};

/** Contact, Support, Investment, Developers and Partners pages: one layout, one form per topic. */
export function ContactPage({ topic }: { topic: ContactTopic }) {
  const { t } = useTranslation();
  const k = `sitePages.pages.${topic}`;
  const points = t(`${k}.points`, { returnObjects: true });
  const list = Array.isArray(points) ? (points as string[]) : [];
  return (
    <SiteLayout eyebrow={t(`${k}.eyebrow`)} title={t(`${k}.title`)} lead={t(`${k}.lead`)} testId={`site-${topic}`}>
      <div className="sp-split">
        <aside className="sp-points" data-gl-reveal>
          <span className="sp-points-ic" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{ICON[topic]}</svg>
          </span>
          <ul>
            {list.map((p, i) => (
              <li key={p} style={{ '--i': i } as React.CSSProperties} data-gl-reveal>{p}</li>
            ))}
          </ul>
          {topic === 'investment' && <p className="sp-fine">{t('sitePages.pages.investment.disclaimer')}</p>}
        </aside>
        <div data-gl-reveal style={{ '--i': 1 } as React.CSSProperties}>
          <ContactForm topic={topic} title={t(`${k}.formTitle`)} />
        </div>
      </div>
    </SiteLayout>
  );
}

export const ContactUs: React.FC = () => <ContactPage topic="contact" />;
export const Support: React.FC = () => <ContactPage topic="support" />;
export const Investors: React.FC = () => <ContactPage topic="investment" />;
export const Developers: React.FC = () => <ContactPage topic="developers" />;
export const Partners: React.FC = () => <ContactPage topic="partners" />;

export default ContactUs;
