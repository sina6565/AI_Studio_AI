import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const FRAMES = ['/showcase/video-chase.webp', '/showcase/video-titan.webp', '/showcase/video-fleet.webp', '/showcase/video-dunes.webp'];

/** Each look is a real colour grade, applied live by the browser. */
export const LOOKS = {
  golden: { filter: 'sepia(.35) saturate(1.35) contrast(1.08) brightness(1.06) hue-rotate(-8deg)', wash: 'linear-gradient(160deg, rgba(255,190,90,.35), rgba(255,90,40,.12) 60%, transparent)' },
  noir: { filter: 'grayscale(1) contrast(1.45) brightness(.92)', wash: 'radial-gradient(ellipse at 50% 40%, transparent 40%, rgba(0,0,0,.55))' },
  neon: { filter: 'saturate(1.8) contrast(1.15) hue-rotate(28deg)', wash: 'linear-gradient(200deg, rgba(255,60,200,.32), rgba(40,220,255,.22) 70%)' },
  dream: { filter: 'saturate(.8) brightness(1.14) contrast(.9) blur(.4px)', wash: 'linear-gradient(180deg, rgba(255,220,255,.32), rgba(170,210,255,.18))' },
  teal: { filter: 'saturate(1.25) contrast(1.12)', wash: 'linear-gradient(90deg, rgba(0,150,170,.34), rgba(255,140,40,.26))' },
} as const;
export type Look = keyof typeof LOOKS;

/** IMAGE world demo: a before/after slider over a live colour grade. */
const ImageGrade: React.FC = () => {
  const { t } = useTranslation();
  const [pos, setPos] = useState(52);
  const [look, setLook] = useState<Look>('golden');
  const [frame, setFrame] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

  const fromPointer = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };

  return (
    <div className="cd cd-image" data-testid="demo-image">
      <div className="cd-head"><h3>{t('cosmos.demo.image.title')}</h3><p>{t('cosmos.demo.image.hint')}</p></div>
      <div
        ref={box}
        className="cd-compare"
        dir="ltr"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); fromPointer(e.clientX); }}
        onPointerMove={(e) => { if (e.buttons) fromPointer(e.clientX); }}
      >
        <img src={FRAMES[frame]} alt="" draggable={false} />
        <div className="cd-after" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
          <img src={FRAMES[frame]} alt="" draggable={false} style={{ filter: LOOKS[look].filter }} />
          <span className="cd-wash" style={{ background: LOOKS[look].wash }} />
        </div>
        <span className="cd-tag cd-tag-a">{t('cosmos.demo.image.before')}</span>
        <span className="cd-tag cd-tag-b">{t('cosmos.demo.image.after')}</span>
        <span className="cd-handle" style={{ left: `${pos}%` }} aria-hidden="true"><i /></span>
        <input
          type="range" min={0} max={100} value={Math.round(pos)} className="cd-range"
          aria-label={t('cosmos.demo.image.slider')}
          onChange={(e) => setPos(Number(e.target.value))}
          data-testid="demo-image-range"
        />
      </div>
      <div className="cd-row" dir={rtl ? 'rtl' : 'ltr'}>
        <div className="cd-chips" role="radiogroup" aria-label={t('cosmos.demo.image.title')}>
          {(Object.keys(LOOKS) as Look[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={look === k} className={`cd-chip ${look === k ? 'is-on' : ''}`} onClick={() => setLook(k)}>
              {t(`cosmos.demo.image.looks.${k}`)}
            </button>
          ))}
        </div>
        <div className="cd-thumbs" role="radiogroup" aria-label={t('cosmos.demo.image.frames')}>
          {FRAMES.map((f, i) => (
            <button key={f} type="button" role="radio" aria-checked={frame === i} aria-label={`${t('cosmos.demo.image.frames')} ${i + 1}`} className={`cd-thumb ${frame === i ? 'is-on' : ''}`} onClick={() => setFrame(i)}>
              <img src={f} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ImageGrade;
