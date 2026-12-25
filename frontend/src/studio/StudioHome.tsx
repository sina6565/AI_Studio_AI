import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SiteFooter from '../components/cinematic/SiteFooter';
import WaitlistForm from '../launch/WaitlistForm';
import { CAMPAIGN_MODE } from '../launch/campaign';
import { openGuestGate } from '../explore/guest';
import { formatPrice } from '../components/plus/PricingTable';
import RegionSwitch from '../components/plus/RegionSwitch';
import { currencyForRegion, usePricingRegion } from '../components/plus/region';
import { staticPricing } from '../components/plus/staticPricing';
import StudioNav from './StudioNav';
import OrbitHero from '../components/demoV2/OrbitHero';
import { MascotGuide } from '../components/demoV2/DemoStrip';
import type { WorldDef } from '../components/cinematic/worlds';
import { PROMPT_WORLDS, PROVIDERS, STEPS, USES, WORK, WORLDS, type PromptWorld, type WorkItem } from './homeContent';
import { useReducedMotion, useSxReveal } from './hooks';
import './studio.css';
import './home.css';

// The promo film player loads only when the visitor asks for it (keeps the home LCP light).
const FilmModal = React.lazy(() => import('../components/film/DemoFilm').then((m) => ({ default: m.FilmModal })));

/**
 * Studio home (owner, 2026-12-23): calm and product-first. One promise, a
 * prompt box with a single CTA, then real outputs, the six worlds, the models,
 * how it works, use cases, pricing, FAQ and early access. The orbit universe
 * lives on at /universe (and the previous glass home at /glass); the launch
 * promo, countdown and daily drops stay on /launch.
 */
const StudioHome: React.FC = () => {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const reduced = useReducedMotion();
  const root = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  useSxReveal(root, !reduced);

  useEffect(() => {
    const id = hash.replace(/^#/, '');
    if (!id) return;
    const el = document.getElementById(id);
    if (el) window.setTimeout(() => el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }), 30);
  }, [hash, reduced]);

  return (
    <main ref={root} className={`sx sxh ${fa ? 'is-fa' : 'is-en'} ${reduced ? 'is-still' : 'is-motion'}`} data-testid="studio-home">
      <StudioNav />
      <Hero fa={fa} reduced={reduced} />
      <StudioAtWork reduced={reduced} />
      <Worlds />
      <Models />
      <How />
      <Uses />
      <PricingPeek fa={fa} />
      <Faq />
      <section className="sx-section sxh-final" id="early-access" aria-labelledby="sxh-final-title">
        <div className="sx-wrap sxh-final-in" data-sx-reveal>
          <div>
            <p className="sx-eyebrow">{t('studioHome.final.kicker')}</p>
            <h2 id="sxh-final-title" className="sx-h2">{t('studioHome.final.title')}</h2>
            <p className="sx-lede">{t('studioHome.final.sub')}</p>
          </div>
          <div className="sxh-final-form"><WaitlistForm source="footer" compact /></div>
        </div>
      </section>
      <SiteFooter id="about" />
    </main>
  );
};

/* ───────────────────────── Hero ───────────────────────── */

const isLite = () => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return window.matchMedia('(max-width: 760px), (pointer: coarse)').matches
    || Boolean(nav.connection?.saveData)
    || (nav.hardwareConcurrency ?? 8) <= 4
    || (nav.deviceMemory ?? 8) <= 2;
};

const Hero: React.FC<{ fa: boolean; reduced: boolean }> = ({ fa, reduced }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [world, setWorld] = useState<PromptWorld>('web');
  const [text, setText] = useState('');
  const [film, setFilm] = useState(false);
  const [lite] = useState(isLite);
  const area = useRef<HTMLTextAreaElement>(null);

  // The prompt never leaves the browser during the campaign: sending opens the early-access dialog.
  const send = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (CAMPAIGN_MODE) {
      openGuestGate({ redirect: '/' });
      return;
    }
    const prompt = text.trim() || t(`studioHome.hero.examples.${world}`);
    navigate(`/studio?world=${world}&prompt=${encodeURIComponent(prompt)}`);
  };

  // A planet opens its world page, which plays the matching entry (components/world/WorldEntry).
  const openWorld = (w: WorldDef) => navigate(`/world/${w.key}`, { state: { orbitEnter: w.key } });

  return (
    <section className="sxh-hero is-v2" id="top" aria-labelledby="sxh-title">
      <div className="v2-stars" aria-hidden="true" />
      <div className="sx-wrap sxh-hero-in">
        <p className="sx-eyebrow sxh-hero-eyebrow"><span className="sx-dot" aria-hidden="true" />{t('studioHome.hero.eyebrow')}</p>
        <h1 id="sxh-title" className="sx-h1">
          <span className="sxh-t1 v2-display">{t('studioHome.hero.title1')}</span>{' '}
          <span className="sxh-t2">{t('studioHome.hero.title2')}</span>
        </h1>
      </div>

      <OrbitHero rtl={fa} reduced={reduced} lite={lite} onWorld={openWorld} />

      <div className="sx-wrap sxh-hero-low">
        <p className="sx-lede sxh-lede">{t('studioHome.hero.lede')}</p>
        <div className="sxh-ask">
          <MascotGuide line={t('demoV2.mascot')} size={lite ? 64 : 84} className="sxh-mascot" />
          <form className="sxh-prompt" onSubmit={send} data-testid="hero-prompt">
            <label htmlFor="sxh-prompt-text" className="sxh-sr">{t('studioHome.hero.promptLabel')}</label>
            <div className="sxh-prompt-top">
              <svg className="v2-spark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M12 2.5 13.9 9.4 20.8 11.3 13.9 13.2 12 20.1 10.1 13.2 3.2 11.3 10.1 9.4Z" fill="currentColor" /></svg>
              <textarea
                id="sxh-prompt-text"
                ref={area}
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e); }}
                placeholder={t(`studioHome.hero.examples.${world}`) + '…'}
                dir="auto"
                maxLength={600}
              />
              <button type="submit" className="sxh-go" aria-label={CAMPAIGN_MODE ? t('studioHome.hero.send') : t('studioHome.hero.sendOpen')} data-testid="hero-go">
                <span className="v2-arrow" aria-hidden="true">→</span>
              </button>
            </div>
            <div className="sxh-prompt-row">
              <div className="sxh-chips" role="radiogroup" aria-label={t('studioHome.nav.worlds')}>
                {PROMPT_WORLDS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    role="radio"
                    aria-checked={world === w}
                    className={`sxh-chip ${world === w ? 'is-on' : ''}`}
                    onClick={() => { setWorld(w); area.current?.focus(); }}
                    data-testid={`hero-chip-${w}`}
                  >
                    {t(`studioHome.hero.chips.${w}`)}
                  </button>
                ))}
              </div>
              <button type="submit" className="sx-btn sx-btn-gold sxh-send" data-testid="hero-cta">
                {CAMPAIGN_MODE ? t('studioHome.hero.send') : t('studioHome.hero.sendOpen')}
                <span className="sx-arrow" aria-hidden="true">→</span>
              </button>
            </div>
          </form>
        </div>
        <p className="sxh-free">{t('studioHome.hero.free')}</p>
        <div className="sxh-hero-links">
          <button type="button" className="sx-link sxh-film" onClick={() => setFilm(true)} data-testid="hero-film">
            <span className="sxh-play" aria-hidden="true">▶</span>{t('studioHome.hero.film')}
          </button>
          <Link to="/universe" className="sx-link sxh-universe" data-testid="hero-universe">
            {t('studioHome.hero.universe')} <span className="sx-arrow" aria-hidden="true">→</span>
          </Link>
        </div>
        <span className="sxh-hidden-lang" lang={fa ? 'fa' : 'en'} />
      </div>
      {film && <Suspense fallback={null}><FilmModal open={film} onClose={() => setFilm(false)} /></Suspense>}
    </section>
  );
};

/* ───────────────────────── Studio at work ───────────────────────── */

const StudioAtWork: React.FC<{ reduced: boolean }> = ({ reduced }) => {
  const { t } = useTranslation();
  return (
    <section className="sx-section" id="work" aria-labelledby="sxh-work-title">
      <div className="sx-wrap">
        <header className="sx-head is-split" data-sx-reveal>
          <div>
            <p className="sx-eyebrow">{t('studioHome.work.kicker')}</p>
            <h2 id="sxh-work-title" className="sx-h2">{t('studioHome.work.title')}</h2>
          </div>
          <p className="sx-lede">{t('studioHome.work.sub')}</p>
        </header>
        <div className="sxh-work">
          {WORK.map((w) => <WorkCard key={w.id} item={w} reduced={reduced} />)}
        </div>
      </div>
    </section>
  );
};

const WorkCard: React.FC<{ item: WorkItem; reduced: boolean }> = ({ item, reduced }) => {
  const { t } = useTranslation();
  const box = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [near, setNear] = useState(false);
  const [playing, setPlaying] = useState(false);

  // Footage loads only near the viewport and only plays while visible (poster first, never under reduced motion / Data Saver).
  useEffect(() => {
    if (item.kind !== 'video' || reduced) return undefined;
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver || typeof IntersectionObserver === 'undefined') return undefined;
    const el = box.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) setNear(true);
      const v = video.current;
      if (!v) return;
      if (e.isIntersecting) v.play().catch(() => undefined);
      else v.pause();
    }, { rootMargin: '200px 0px', threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [item.kind, reduced]);

  const toggleAudio = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    else { a.pause(); setPlaying(false); }
  };

  return (
    <article ref={box} className={`sx-card sxh-wc is-${item.size} is-${item.kind}`} data-sx-reveal data-testid={`work-${item.id}`}>
      <div className="sxh-wc-media">
        {item.kind === 'video' && near ? (
          <video ref={video} muted loop playsInline preload="none" poster={item.poster} aria-hidden="true">
            {item.src?.webm && <source src={item.src.webm} type="video/webm" />}
            {item.src?.mp4 && <source src={item.src.mp4} type="video/mp4" />}
          </video>
        ) : (
          <img src={item.poster} alt={t(`studioHome.work.items.${item.id}.title`)} loading="lazy" decoding="async" />
        )}
        <span className="sx-chip sxh-wc-chip"><span className="sx-dot" aria-hidden="true" />{t(`studioHome.work.status.${item.status}`)}</span>
        {item.kind === 'audio' && (
          <>
            <button type="button" className="sxh-wc-play" onClick={toggleAudio} aria-pressed={playing} data-testid="work-voice-play">
              <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
              <span>{playing ? t('studioHome.work.pause') : t('studioHome.work.play')}</span>
            </button>
            <audio ref={audio} src={item.src?.mp3} preload="none" onEnded={() => setPlaying(false)} />
          </>
        )}
      </div>
      <div className="sxh-wc-body">
        <h3 className="sxh-wc-title">{t(`studioHome.work.items.${item.id}.title`)}</h3>
        <p className="sx-small">{t(`studioHome.work.items.${item.id}.meta`)}</p>
      </div>
    </article>
  );
};

/* ───────────────────────── Worlds ───────────────────────── */

const Worlds: React.FC = () => {
  const { t } = useTranslation();
  return (
    <section className="sx-section is-tint" id="worlds" aria-labelledby="sxh-worlds-title">
      <div className="sx-wrap">
        <header className="sx-head" data-sx-reveal>
          <p className="sx-eyebrow">{t('studioHome.worlds.kicker')}</p>
          <h2 id="sxh-worlds-title" className="sx-h2">{t('studioHome.worlds.title')}</h2>
          <p className="sx-lede">{t('studioHome.worlds.sub')}</p>
        </header>
        <ul className="sxh-worlds">
          {WORLDS.map((w) => (
            <li key={w.id} data-sx-reveal>
              <Link to={w.route} className="sx-card sxh-world" data-testid={`world-${w.id}`}>
                <span className="sxh-world-art"><img src={w.art} alt="" loading="lazy" decoding="async" /></span>
                <span className="sxh-world-body">
                  <span className="sxh-world-top">
                    <span className="sx-h3">{t(`studioHome.worlds.items.${w.id}.name`)}</span>
                    <span className="sxh-world-fact">{t(`studioHome.worlds.items.${w.id}.fact`)}</span>
                  </span>
                  <span className="sxh-world-line">{t(`studioHome.worlds.items.${w.id}.line`)}</span>
                  <span className="sxh-world-open">{t('studioHome.worlds.open')} <span className="sx-arrow" aria-hidden="true">→</span></span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* ───────────────────────── Models ───────────────────────── */

const Models: React.FC = () => {
  const { t } = useTranslation();
  const chain = t('studioHome.models.chain', { returnObjects: true }) as string[];
  return (
    <section className="sx-section" id="models" aria-labelledby="sxh-models-title">
      <div className="sx-wrap sxh-models">
        <div data-sx-reveal>
          <p className="sx-eyebrow">{t('studioHome.models.kicker')}</p>
          <h2 id="sxh-models-title" className="sx-h2">{t('studioHome.models.title')}</h2>
          <p className="sx-lede">{t('studioHome.models.sub')}</p>
          <ol className="sxh-chain" aria-label={t('studioHome.models.kicker')}>
            {chain.map((c, i) => <li key={c} className={i === chain.length - 1 ? 'is-end' : ''}>{c}</li>)}
          </ol>
          <p className="sx-small sxh-honest">{t('studioHome.models.honest')}</p>
        </div>
        <ul className="sxh-providers" data-sx-reveal>
          {PROVIDERS.map((p) => (
            <li key={p} className="sxh-provider">
              <span className="sxh-provider-mark" aria-hidden="true">{t(`studioHome.models.items.${p}.name`).replace(/^مدل‌های رایگان /, '').charAt(0)}</span>
              <span>
                <span className="sxh-provider-name" dir="auto">{t(`studioHome.models.items.${p}.name`)}</span>
                <span className="sxh-provider-role">{t(`studioHome.models.items.${p}.role`)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* ───────────────────────── How it works ───────────────────────── */

const How: React.FC = () => {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const num = (n: number) => (fa ? n.toLocaleString('fa-IR') : String(n));
  const dirs = t('studioHome.how.mini.directions', { returnObjects: true }) as string[];
  const build = t('studioHome.how.mini.build', { returnObjects: true }) as string[];
  const qa = t('studioHome.how.mini.qa', { returnObjects: true }) as string[];
  const mini: Record<(typeof STEPS)[number], React.ReactNode> = {
    plan: (
      <div className="sxh-mini-dirs">
        {dirs.map((d, i) => (
          <span key={d} className={`sxh-dir is-${i} ${i === 0 ? 'is-picked' : ''}`}><i aria-hidden="true" /><b>{d}</b></span>
        ))}
      </div>
    ),
    build: (
      <ul className="sxh-mini-list">
        {build.map((b, i) => <li key={b} className={i < 3 ? 'is-done' : 'is-now'}><span aria-hidden="true">{i < 3 ? '✓' : '•'}</span>{b}</li>)}
      </ul>
    ),
    qa: (
      <ul className="sxh-mini-list is-qa">
        {qa.map((q) => <li key={q} className="is-done"><span aria-hidden="true">✓</span>{q}</li>)}
      </ul>
    ),
    publish: (
      <div className="sxh-mini-pub">
        <span className="sxh-mini-link" dir="ltr">sina.studio/s/…</span>
        <span className="sx-small">{t('studioHome.how.mini.link')}</span>
        <span className="sxh-mini-tags"><b>{t('studioHome.how.mini.zip')}</b><b>{t('studioHome.how.mini.apk')}</b></span>
      </div>
    ),
  };
  return (
    <section className="sx-section is-tint" id="how" aria-labelledby="sxh-how-title">
      <div className="sx-wrap">
        <header className="sx-head" data-sx-reveal>
          <p className="sx-eyebrow">{t('studioHome.how.kicker')}</p>
          <h2 id="sxh-how-title" className="sx-h2">{t('studioHome.how.title')}</h2>
          <p className="sx-lede">{t('studioHome.how.sub')}</p>
        </header>
        <ol className="sxh-steps">
          {STEPS.map((s, i) => (
            <li key={s} className="sxh-step" data-sx-reveal data-testid={`step-${s}`}>
              <span className="sxh-step-n" aria-hidden="true">{num(i + 1)}</span>
              <h3 className="sx-h3">{t(`studioHome.how.steps.${s}.title`)}</h3>
              <p>{t(`studioHome.how.steps.${s}.body`)}</p>
              <div className="sxh-mini" aria-hidden="true">{mini[s]}</div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};

/* ───────────────────────── Use cases ───────────────────────── */

const Uses: React.FC = () => {
  const { t } = useTranslation();
  return (
    <section className="sx-section" id="uses" aria-labelledby="sxh-uses-title">
      <div className="sx-wrap">
        <header className="sx-head" data-sx-reveal>
          <p className="sx-eyebrow">{t('studioHome.uses.kicker')}</p>
          <h2 id="sxh-uses-title" className="sx-h2">{t('studioHome.uses.title')}</h2>
        </header>
        <ul className="sxh-uses">
          {USES.map((u) => (
            <li key={u} className="sxh-use" data-sx-reveal>
              <h3 className="sx-h3">{t(`studioHome.uses.items.${u}.title`)}</h3>
              <p>{t(`studioHome.uses.items.${u}.body`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* ───────────────────────── Pricing ───────────────────────── */

export const PricingPeek: React.FC<{ fa: boolean }> = ({ fa }) => {
  const { t, i18n } = useTranslation();
  const [region, setRegion] = usePricingRegion(i18n.language);
  const pricing = staticPricing(fa ? 'fa' : 'en', new Date(), currencyForRegion(region));
  const monthly = pricing.plans.find((p) => p.id === 'plus_monthly')!.price;
  const fmt = (v: number) => formatPrice({ currency: monthly.currency, value: v }, fa);
  const num = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US');
  return (
    <section className="sx-section is-tint" id="pricing" aria-labelledby="sxh-pricing-title" data-testid="pricing-teaser">
      <div className="sx-wrap">
        <header className="sx-head is-split" data-sx-reveal>
          <div>
            <p className="sx-eyebrow">{t('studioHome.pricing.kicker')}</p>
            <h2 id="sxh-pricing-title" className="sx-h2">{t('studioHome.pricing.title')}</h2>
          </div>
          <p className="sx-lede">{t('studioHome.pricing.sub')}</p>
        </header>
        <div className="sxh-price-switch" data-sx-reveal>
          <RegionSwitch value={region} onChange={setRegion} />
          <span className="sx-small">{t(`pricingRegion.${region}.note`)}</span>
        </div>
        <div className="sxh-prices" data-sx-reveal>
          <article className="sx-card sxh-price">
            <h3 className="sx-h3">{t('studioHome.pricing.freeName')}</h3>
            <p className="sxh-price-big" dir={fa ? 'rtl' : 'ltr'}>{fmt(0)}</p>
            <p className="sx-small">{t('studioHome.pricing.freeLine', { n: num.format(pricing.free?.dailyCredits ?? 20) })}</p>
          </article>
          <article className="sx-card sxh-price is-plus">
            <h3 className="sx-h3">{t('studioHome.pricing.plusName')}</h3>
            <p className="sxh-price-big" data-testid="teaser-price">
              <span dir={fa ? 'rtl' : 'ltr'}>{t('studioHome.pricing.from', { price: fmt(monthly.amount) })}</span>
              {monthly.discounted && <s className="sxh-was" data-testid="teaser-was">{t('studioHome.pricing.was', { price: fmt(monthly.original) })}</s>}
            </p>
            <p className="sx-small">{t('studioHome.pricing.plusLine')}{pricing.promo.active ? ` · ${t('studioHome.pricing.promo')}` : ''}</p>
          </article>
          <div className="sxh-price-cta">
            <Link to="/plus" className="sx-btn sx-btn-quiet" data-testid="pricing-teaser-cta">{t('studioHome.pricing.compare')} <span className="sx-arrow" aria-hidden="true">→</span></Link>
            {CAMPAIGN_MODE && <span className="sx-small">{t('studioHome.pricing.soon')}</span>}
          </div>
        </div>
      </div>
    </section>
  );
};

/* ───────────────────────── FAQ ───────────────────────── */

const Faq: React.FC = () => {
  const { t } = useTranslation();
  const items = t('studioHome.faq.items', { returnObjects: true }) as { q: string; a: string }[];
  return (
    <section className="sx-section" id="faq" aria-labelledby="sxh-faq-title">
      <div className="sx-wrap sxh-faq">
        <header data-sx-reveal>
          <p className="sx-eyebrow">{t('studioHome.faq.kicker')}</p>
          <h2 id="sxh-faq-title" className="sx-h2">{t('studioHome.faq.title')}</h2>
        </header>
        <div className="sxh-faq-list" data-sx-reveal>
          {items.map((it) => (
            <details key={it.q} className="sxh-qa">
              <summary>{it.q}<span aria-hidden="true" className="sxh-qa-icon" /></summary>
              <p>{it.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
};

export default StudioHome;
