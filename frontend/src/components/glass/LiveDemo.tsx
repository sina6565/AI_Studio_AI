import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import GameReel from '../cinematic/scenes/GameReel';
import '../cinematic/scenes/scenes.css';

/** Build beats of the website demo: prompt typed, then the page assembles block by block. */
export const SITE_BEATS = 8;
const BEAT_MS = 1100;

/** A website assembling itself inside a glass browser window. Loops while on screen. */
function SiteBuild({ motion }: { motion: boolean }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState(motion ? 0 : SITE_BEATS);

  useEffect(() => {
    if (!motion) {
      setBeat(SITE_BEATS);
      return undefined;
    }
    let onScreen = false;
    const id = window.setInterval(() => {
      if (onScreen && !document.hidden) setBeat((b) => (b >= SITE_BEATS + 3 ? 0 : b + 1));
    }, BEAT_MS);
    let io: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined' && ref.current) {
      io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }, { threshold: 0.2 });
      io.observe(ref.current);
    } else onScreen = true;
    return () => {
      window.clearInterval(id);
      io?.disconnect();
    };
  }, [motion]);

  const on = (n: number) => (beat >= n ? 'is-on' : '');
  return (
    <div className="gl-site glass" ref={ref} data-beat={beat}>
      <div className="gl-site-bar">
        <span className="gl-site-dots" aria-hidden="true"><i /><i /><i /></span>
        <span className="gl-site-url" dir="ltr">{t('cine.worlds.web.url')}</span>
        <span className={`gl-site-status ${beat >= SITE_BEATS ? 'is-done' : ''}`}>
          {t(beat >= SITE_BEATS ? 'glass.demo.published' : 'glass.demo.building')}
        </span>
      </div>
      <div className="gl-site-prompt">
        <span className="gl-site-caret" aria-hidden="true" />
        <span className="gl-site-typed" style={{ ['--typed' as string]: beat >= 1 ? 1 : 0 }}>{t('glass.demo.sitePrompt')}</span>
      </div>
      <div className="gl-site-page" aria-hidden="true">
        <div className={`gl-sb gl-sb-nav ${on(2)}`}><b /><i /><i /><i /><em /></div>
        <div className={`gl-sb gl-sb-hero ${on(3)}`}>
          <div><b /><b className="is-short" /><i /><em /></div>
          <span className="gl-sb-img" />
        </div>
        <div className={`gl-sb-cards ${on(5)}`}>
          <span className="gl-sb gl-sb-card" /><span className="gl-sb gl-sb-card" /><span className="gl-sb gl-sb-card" />
        </div>
        <div className={`gl-sb gl-sb-foot ${on(7)}`}><i /><i /><i /></div>
        <span className={`gl-sb-scan ${beat > 0 && beat < SITE_BEATS ? 'is-on' : ''}`} />
      </div>
      <ol className="gl-site-log">
        {(['layout', 'copy', 'sections', 'publish'] as const).map((k, i) => (
          <li key={k} className={beat >= 2 + i * 2 ? 'is-done' : beat >= 1 + i * 2 ? 'is-now' : ''}>{t(`glass.demo.log.${k}`)}</li>
        ))}
      </ol>
    </div>
  );
}

export function LiveDemo({ motion }: { motion: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="gl-demo-grid">
      <figure className="gl-demo-card" data-gl-reveal style={{ ['--wc' as string]: '#38a8ff', ['--wa' as string]: '#8fe8ff' }}>
        <figcaption>
          <span className="gl-eyebrow">{t('glass.demo.webKicker')}</span>
          <h3>{t('glass.demo.webTitle')}</h3>
        </figcaption>
        <SiteBuild motion={motion} />
      </figure>
      <figure className="gl-demo-card" data-gl-reveal style={{ ['--wc' as string]: '#ff9a2e', ['--wa' as string]: '#ffd36b' }}>
        <figcaption>
          <span className="gl-eyebrow">{t('glass.demo.gameKicker')}</span>
          <h3>{t('glass.demo.gameTitle')}</h3>
        </figcaption>
        <div className="gl-console glass">
          <GameReel />
        </div>
      </figure>
    </div>
  );
}

export default LiveDemo;
