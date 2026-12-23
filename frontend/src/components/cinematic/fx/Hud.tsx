import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { WORLDS, type WorldDef } from '../worlds';
import { WORLD_FX, sectorNum } from './worldFx';
import { fxState } from './fxState';
import { sfx } from './sfx';

/**
 * Game HUD over the cinematic flight: frame brackets, a sector readout with
 * live coordinates, a journey gauge and a star map of the six worlds that
 * doubles as fast travel (also on keys 1–6). Numbers tick from the shared
 * fxState in their own rAF, so the HUD never re-renders the page.
 */
export interface HudProps {
  /** World the camera is at or heading to (-1 in open space). */
  active: number;
  onTravel: (w: WorldDef, i: number) => void;
  onHome: () => void;
}

export function Hud({ active, onTravel, onHome }: HudProps) {
  const { t, i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const rootRef = useRef<HTMLDivElement>(null);
  const coordRef = useRef<HTMLSpanElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    let frame = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      frame += 1;
      const el = rootRef.current;
      if (!el) return;
      el.style.setProperty('--hud-o', (1 - fxState.hero).toFixed(3));
      el.style.setProperty('--p', fxState.progress.toFixed(4));
      el.style.setProperty('--warp', fxState.warp.toFixed(3));
      if (frame % 4 === 0) {
        const p = fxState.progress;
        if (coordRef.current) coordRef.current.textContent = `X ${(p * 4821 + 112).toFixed(1)}  Y ${(Math.sin(p * 9) * 640).toFixed(1)}  Z ${(p * 9000).toFixed(0)}`;
        if (speedRef.current) speedRef.current.textContent = `${(fxState.warp * 0.99 * 100).toFixed(0).padStart(2, '0')}% C`;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const w = active >= 0 ? WORLDS[active] : null;
  const fx = w ? WORLD_FX[w.key] : null;
  const num = (n: number) => (fa ? (n + 1).toLocaleString('fa-IR') : sectorNum(n));

  return (
    <div className={`hud ${w ? `hud-in hud-${w.key}` : 'hud-space'}`} ref={rootRef} style={w ? ({ ['--wc' as string]: w.color, ['--wa' as string]: w.accent } as React.CSSProperties) : undefined}>
      <span className="hud-corner hud-tl" aria-hidden="true" />
      <span className="hud-corner hud-tr" aria-hidden="true" />
      <span className="hud-corner hud-bl" aria-hidden="true" />
      <span className="hud-corner hud-br" aria-hidden="true" />

      <div className="hud-gauge" aria-hidden="true">
        <i className="hud-gauge-fill" />
        {WORLDS.map((wd, i) => (
          <b key={wd.key} className={i === active ? 'is-on' : ''} style={{ ['--i' as string]: i, ['--wc' as string]: wd.color } as React.CSSProperties} />
        ))}
      </div>

      <div className="hud-sector" aria-live="polite">
        <span className="hud-sector-code" dir="ltr">{fx ? `${fx.sector} · ${w?.label}` : 'S-00 · SINA'}</span>
        <strong className="hud-sector-name">{w ? t(`cine.worlds.${w.key}.title`) : t('cine.hud.space')}</strong>
        <span className="hud-readout" dir="ltr">
          <span ref={coordRef}>X 112.0  Y 0.0  Z 0</span>
          <span className="hud-speed" ref={speedRef}>00% C</span>
        </span>
      </div>

      <nav className="hud-map" aria-label={t('cine.hud.map')}>
        <button type="button" className={`hud-map-core ${active < 0 ? 'is-on' : ''}`} onClick={() => { sfx.cue('ui-select'); onHome(); }} aria-label={t('cine.hud.home')}>
          <span aria-hidden="true" />
        </button>
        <ol>
          {WORLDS.map((wd, i) => (
            <li key={wd.key}>
              <button
                type="button"
                className={i === active ? 'is-on' : ''}
                style={{ ['--wc' as string]: wd.color } as React.CSSProperties}
                onClick={() => { sfx.cue('ui-select'); onTravel(wd, i); }}
                onMouseEnter={() => sfx.cue('ui-hover')}
                aria-label={t('cine.hud.travel', { world: t(`cine.worlds.${wd.key}.title`) })}
                aria-current={i === active ? 'location' : undefined}
                aria-keyshortcuts={String(i + 1)}
              >
                <span className="hud-map-num" aria-hidden="true">{num(i)}</span>
                <img src={wd.planetSmall} alt="" draggable={false} decoding="async" loading="lazy" />
                <span className="hud-map-label">{t(`cine.planets.${wd.key}`)}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <p className="hud-keys" aria-hidden="true">{t('cine.hud.keys')}</p>
    </div>
  );
}

export default Hud;
