import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SinaOrb from '../guide/SinaOrb';
import type { GuideMood } from '../guide/guideScript';

export const HOW_STEPS = ['idea', 'plan', 'build', 'launch'] as const;
const MOODS: GuideMood[] = ['wave', 'think', 'talk', 'idle'];

/** "How it works": four glass steps with SINA, the robot guide, explaining the active one. */
export function HowItWorks({ motion }: { motion: boolean }) {
  const { t } = useTranslation();
  const [active, setActive] = useState(0);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
      }
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    stepRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="gl-how">
      <div className="gl-how-guide" data-gl-reveal>
        <div className="gl-how-stage glass">
          <span className="gl-how-aura" aria-hidden="true" />
          <SinaOrb mood={MOODS[active]} size={190} tricks={motion} className="gl-how-orb" />
          <div className="gl-how-bubble" aria-live="polite">
            <span className="gl-how-name" dir="ltr">SINA</span>
            <p key={active}>{t(`glass.how.say.${HOW_STEPS[active]}`)}</p>
          </div>
          <ol className="gl-how-dots" aria-hidden="true">
            {HOW_STEPS.map((s, i) => <li key={s} className={i === active ? 'is-on' : i < active ? 'is-done' : ''} />)}
          </ol>
        </div>
      </div>
      <ol className="gl-how-steps">
        {HOW_STEPS.map((s, i) => (
          <li
            key={s}
            ref={(el) => { stepRefs.current[i] = el; }}
            data-step={i}
            data-gl-reveal
            className={`gl-how-step glass ${i === active ? 'is-active' : ''}`}
            onPointerEnter={() => setActive(i)}
          >
            <span className="gl-how-no" dir="ltr">{String(i + 1).padStart(2, '0')}</span>
            <div>
              <h3>{t(`glass.how.steps.${s}.title`)}</h3>
              <p>{t(`glass.how.steps.${s}.body`)}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default HowItWorks;
