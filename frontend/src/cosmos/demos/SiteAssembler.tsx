import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Kind = 'cafe' | 'studio' | 'school';
const KINDS: Kind[] = ['cafe', 'studio', 'school'];
const THEME: Record<Kind, { a: string; b: string; ink: string; img: string }> = {
  cafe: { a: '#f4e3c8', b: '#8a4b1f', ink: '#2b1608', img: 'radial-gradient(circle at 30% 35%, #fff3d6 0 12%, transparent 13%), radial-gradient(circle at 62% 60%, #c97b3c 0 22%, transparent 23%), linear-gradient(135deg, #e9b77a, #7a3a12)' },
  studio: { a: '#16161c', b: '#e8d2a6', ink: '#f6efe2', img: 'url(/brand/universe/world-character-stage.webp) center/cover' },
  school: { a: '#eaf4ff', b: '#1f6fd1', ink: '#0b2340', img: 'radial-gradient(circle at 70% 30%, #ffd36b 0 10%, transparent 11%), linear-gradient(160deg, #7ec2ff, #1f6fd1 70%)' },
};

interface SiteCopy { brand: string; hero: string; sub: string; cta: string; s1: string; s2: string; s3: string }

/**
 * WEB world demo: a page that builds itself in front of you: frame, nav,
 * headline typed in, hero image wiping in, sections rising, the call to action
 * landing last. Pick another business and it rebuilds.
 */
const SiteAssembler: React.FC = () => {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Kind>('cafe');
  const [run, setRun] = useState(0);
  const [typed, setTyped] = useState(0);
  const copy = t(`cosmos.demo.web.sites.${kind}`, { returnObjects: true }) as SiteCopy;
  const nav = t('cosmos.demo.web.nav', { returnObjects: true }) as string[];
  const theme = THEME[kind];

  useEffect(() => {
    setTyped(0);
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { setTyped(copy.hero.length); return undefined; }
    let i = 0;
    const start = window.setTimeout(function tick() {
      i += 1; setTyped(i);
      if (i < copy.hero.length) timer = window.setTimeout(tick, 34);
    }, 650);
    let timer = start;
    return () => window.clearTimeout(timer);
  }, [kind, run, copy.hero]);

  return (
    <div className="cd cd-web" data-testid="demo-web">
      <div className="cd-head"><h3>{t('cosmos.demo.web.title')}</h3><p>{t('cosmos.demo.web.hint')}</p></div>
      <div className="cd-browser" key={`${kind}-${run}`} style={{ '--sa': theme.a, '--sb': theme.b, '--si': theme.ink } as React.CSSProperties}>
        <div className="cd-browser-bar" aria-hidden="true"><i /><i /><i /><span dir="ltr">{copy.brand.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'sina'}.site</span></div>
        <div className="cd-site" aria-label={copy.brand} role="img">
          <div className="cd-site-nav cd-b1"><strong>{copy.brand}</strong><span>{nav.map((x) => <em key={x}>{x}</em>)}</span></div>
          <div className="cd-site-hero">
            <div className="cd-site-copy">
              <p className="cd-site-h">{copy.hero.slice(0, typed)}<span className="cd-caret" aria-hidden="true" /></p>
              <p className="cd-site-sub cd-b2">{copy.sub}</p>
              <span className="cd-site-cta cd-b5">{copy.cta}</span>
            </div>
            <div className="cd-site-img cd-b3" style={{ background: theme.img }} />
          </div>
          <div className="cd-site-sections">
            {[copy.s1, copy.s2, copy.s3].map((s, i) => (
              <div key={s} className={`cd-site-sec cd-b4`} style={{ animationDelay: `${1.9 + i * 0.18}s` }}><b>{s}</b><i /><i /></div>
            ))}
          </div>
        </div>
      </div>
      <div className="cd-row">
        <div className="cd-chips" role="radiogroup" aria-label={t('cosmos.demo.web.title')}>
          {KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={`cd-chip ${kind === k ? 'is-on' : ''}`} onClick={() => setKind(k)}>{t(`cosmos.demo.web.kinds.${k}`)}</button>
          ))}
        </div>
        <button type="button" className="cs-btn cs-btn-ghost" onClick={() => setRun((r) => r + 1)} data-testid="demo-web-replay">{t('cosmos.demo.web.replay')}</button>
      </div>
    </div>
  );
};

export default SiteAssembler;
