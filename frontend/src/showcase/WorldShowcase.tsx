import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { publicUrl } from '../launch/campaign';
import { openGuestGate } from '../explore/guest';
import { WORLD_SHOWCASE, pick, type ShowcaseWorld } from './worldShowcase';
import DailyDrops from './DailyDrops';
import './showcase.css';

const MAX_PROMPT = 400;

/**
 * Top of a world page while actions are locked: "what SINA has already built
 * here" (real outputs) and a glass prompt box. The box is a visual only —
 * typing is allowed, sending opens the early-access modal; the text never
 * leaves this input (no request, no echo into the page).
 */
const WorldShowcase: React.FC<{ world: ShowcaseWorld; dropsWorld?: string }> = ({ world, dropsWorld }) => {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const def = WORLD_SHOWCASE[world];
  const [text, setText] = useState('');
  const still = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const send = (e?: React.FormEvent) => { e?.preventDefault(); openGuestGate(); };

  return (
    <section className="sc-world" data-testid={`world-showcase-${world}`} aria-labelledby={`sc-world-${world}`}>
      <header className="sc-head">
        <span className="sc-kicker">{t('showcase.world.kicker')}</span>
        <h2 id={`sc-world-${world}`}>{t(`showcase.world.titles.${world}`)}</h2>
        <p>{t('showcase.world.sub')}</p>
      </header>
      <div className="sc-gallery">
        {def.items.map((it) => (
          <figure key={it.src + it.kind} className={`sc-item is-${it.kind} ${it.wide ? 'is-wide' : ''} ${it.contain ? 'is-contain' : ''}`}>
            {it.kind === 'video' && (
              <video src={publicUrl(it.src)} poster={it.poster ? publicUrl(it.poster) : undefined} muted loop playsInline autoPlay={!still} preload="metadata" controls aria-label={pick(it.caption, fa)} />
            )}
            {it.kind === 'image' && <img src={publicUrl(it.src)} alt={pick(it.caption, fa)} loading="lazy" decoding="async" />}
            {it.kind === 'audio' && (
              <div className="sc-audio">
                {it.poster && <img src={publicUrl(it.poster)} alt="" loading="lazy" decoding="async" />}
                <audio src={publicUrl(it.src)} controls preload="none" aria-label={pick(it.caption, fa)} />
              </div>
            )}
            <figcaption dir="auto">{pick(it.caption, fa)}</figcaption>
          </figure>
        ))}
      </div>

      <form className="sc-prompt" onSubmit={send} data-testid="showcase-prompt">
        <label htmlFor={`sc-p-${world}`} className="sc-prompt-label">{t('showcase.world.promptLabel')}</label>
        <div className="sc-prompt-row">
          <input
            id={`sc-p-${world}`}
            dir="auto"
            value={text}
            maxLength={MAX_PROMPT}
            onChange={(e) => setText(e.target.value.slice(0, MAX_PROMPT))}
            placeholder={t('showcase.world.placeholder')}
            autoComplete="off"
          />
          <button type="submit" className="sc-btn-gold" data-testid="showcase-send">{t('showcase.world.send')}</button>
        </div>
        <div className="sc-chips" role="list" aria-label={t('showcase.world.suggestions')}>
          {def.prompts.map((p) => (
            <button key={p.en} type="button" role="listitem" className="sc-chip" dir="auto" onClick={() => { setText(pick(p, fa)); openGuestGate(); }}>
              {pick(p, fa)}
            </button>
          ))}
        </div>
        <p className="sc-note">{t('showcase.world.note')}</p>
      </form>
      <DailyDrops world={dropsWorld ?? world} limit={2} />
    </section>
  );
};

export default WorldShowcase;
