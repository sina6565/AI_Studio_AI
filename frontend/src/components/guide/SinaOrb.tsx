import React, { useEffect, useId, useState } from 'react';
import { sfx } from '../cinematic/fx/sfx';
import type { GuideMood } from './guideScript';

/**
 * SINA — the face of SINA AI STUDIO AI. Original SVG art in the painted-universe
 * language of the landing: a molten-gold energy core with painterly veins, a
 * smoked-glass visor with two light eyes, an orbiting film-reel ring, and two
 * floating light "hands" for gestures. Animated with CSS only (guide.css);
 * `mood` switches idle / talk / wave / think. No external assets.
 *
 * v3 tricks (every ~8 s while idle or talking, never with reduced motion):
 *   spin   the two floating hands fly in, grab the orbit ring and spin it
 *   orbit  SINA rides its own orbit ring once around
 *   flip   a happy somersault with a hand clap
 * Each trick plays the robot servo cue (silent unless sound is on).
 */
export const ORB_TRICKS = ['spin', 'orbit', 'flip'] as const;
export type OrbTrick = (typeof ORB_TRICKS)[number];
export const TRICK_EVERY_MS = 8000;
export const TRICK_LENGTH_MS = 2600;

/** Which trick plays on the n-th turn (pure; the cycle is fixed so it never repeats twice in a row). */
export const trickAt = (n: number): OrbTrick => ORB_TRICKS[((n % ORB_TRICKS.length) + ORB_TRICKS.length) % ORB_TRICKS.length];

function useTrick(enabled: boolean): OrbTrick | null {
  const [trick, setTrick] = useState<OrbTrick | null>(null);
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let n = 0;
    let off = 0;
    const id = window.setInterval(() => {
      const next = trickAt(n);
      n += 1;
      setTrick(next);
      sfx.cue('servo', { trick: next });
      off = window.setTimeout(() => setTrick(null), TRICK_LENGTH_MS);
    }, TRICK_EVERY_MS);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(off);
    };
  }, [enabled]);
  return enabled ? trick : null;
}
const SinaOrb: React.FC<{ mood: GuideMood; size?: number; className?: string; tricks?: boolean }> = ({ mood, size = 120, className = '', tricks = true }) => {
  const trick = useTrick(tricks && (mood === 'idle' || mood === 'talk'));
  const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = (k: string) => `so${raw}${k}`;
  const url = (k: string) => `url(#${id(k)})`;
  return (
    <svg
      className={`sina-orb is-${mood} ${trick ? `is-trick is-trick-${trick}` : ''} ${className}`}
      data-trick={trick ?? undefined}
      width={size}
      height={size}
      viewBox="0 0 200 200"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={id('halo')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd36b" stopOpacity=".55" />
          <stop offset="55%" stopColor="#ff9a2e" stopOpacity=".16" />
          <stop offset="100%" stopColor="#ff9a2e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('body')} cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#fff6d6" />
          <stop offset="18%" stopColor="#ffe08a" />
          <stop offset="45%" stopColor="#f0a530" />
          <stop offset="74%" stopColor="#a65712" />
          <stop offset="100%" stopColor="#3a1704" />
        </radialGradient>
        <radialGradient id={id('rim')} cx="50%" cy="50%" r="50%">
          <stop offset="78%" stopColor="#000" stopOpacity="0" />
          <stop offset="96%" stopColor="#ffcf73" stopOpacity=".55" />
          <stop offset="100%" stopColor="#fff2c4" stopOpacity=".9" />
        </radialGradient>
        <linearGradient id={id('visor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2a1608" />
          <stop offset="55%" stopColor="#0d0704" />
          <stop offset="100%" stopColor="#1c0e05" />
        </linearGradient>
        <linearGradient id={id('gloss')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity=".42" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id('eye')} cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="45%" stopColor="#fff1c2" />
          <stop offset="100%" stopColor="#ffb547" />
        </radialGradient>
        <radialGradient id={id('hand')} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#fff7dc" />
          <stop offset="50%" stopColor="#ffc861" />
          <stop offset="100%" stopColor="#b2600f" />
        </radialGradient>
        {/* Painterly veins: low-frequency turbulence, displaced, kept to the sphere. */}
        <filter id={id('paint')} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".022 .05" numOctaves="3" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 .62  0 0 0 0 .18  0 0 0 -2.2 1.35" result="veins" />
          <feComposite in="veins" in2="SourceGraphic" operator="in" />
        </filter>
        <filter id={id('glow')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <clipPath id={id('clip')}><circle cx="100" cy="100" r="58" /></clipPath>
        <clipPath id={id('back')}><rect x="0" y="0" width="200" height="100" /></clipPath>
        <clipPath id={id('front')}><rect x="0" y="100" width="200" height="100" /></clipPath>
      </defs>

      <ellipse className="so-shadow" cx="100" cy="186" rx="38" ry="6" fill="#000" opacity=".45" />

      <g className="so-float">
        <circle className="so-halo" cx="100" cy="100" r="96" fill={url('halo')} />

        {/* Film-reel ring, back half (behind the core). */}
        <g className="so-ringspin">
        <g transform="rotate(-16 100 100)" clipPath={url('back')}>
          <ellipse cx="100" cy="100" rx="86" ry="22" fill="none" stroke="#7a3d08" strokeWidth="9" opacity=".75" />
          <ellipse className="so-reel" cx="100" cy="100" rx="86" ry="22" fill="none" stroke="#2a1205" strokeWidth="4" strokeDasharray="5 6" opacity=".8" />
        </g>
        </g>

        {/* Core + face ride together for the orbit / flip tricks. */}
        <g className="so-body">
        {/* Core */}
        <g className="so-core">
          <circle cx="100" cy="100" r="58" fill={url('body')} />
          <g clipPath={url('clip')} opacity=".55" style={{ mixBlendMode: 'overlay' }}>
            <rect x="40" y="40" width="120" height="120" filter={url('paint')} fill="#fff" />
          </g>
          {/* Energy cracks, like the landing core. */}
          <g className="so-cracks" clipPath={url('clip')} fill="none" stroke="#fff0b8" strokeWidth="1.2" strokeLinecap="round" filter={url('glow')}>
            <path d="M46 118 C62 112 70 124 84 118 S108 128 118 140" />
            <path d="M126 50 C122 62 134 70 128 84" />
            <path d="M150 112 C140 116 138 128 126 132" />
          </g>
          <circle cx="100" cy="100" r="58" fill={url('rim')} />
          <ellipse cx="82" cy="66" rx="22" ry="11" fill="#fff" opacity=".35" transform="rotate(-24 82 66)" />
        </g>

        {/* Visor with eyes and voice bars */}
        <g className="so-face">
          <rect x="56" y="80" width="88" height="44" rx="22" fill={url('visor')} stroke="#ffcf73" strokeOpacity=".55" strokeWidth="1.5" />
          <rect x="62" y="83" width="76" height="14" rx="7" fill={url('gloss')} />
          <g className="so-gaze">
            <g className="so-eyes" filter={url('glow')}>
              <rect className="so-eye" x="76" y="92" width="12" height="18" rx="6" fill={url('eye')} />
              <rect className="so-eye" x="112" y="92" width="12" height="18" rx="6" fill={url('eye')} />
            </g>
          </g>
          <path className="so-smile" d="M90 115 Q100 120 110 115" fill="none" stroke="#ffd98a" strokeWidth="2" strokeLinecap="round" />
          <g className="so-voice" fill="#ffe3a0">
            {[0, 1, 2, 3, 4].map((i) => (
              <rect key={i} className="so-bar" x={89 + i * 5} y="112" width="2.6" height="8" rx="1.3" style={{ ['--i' as string]: i }} />
            ))}
          </g>
        </g>

        </g>

        {/* Film-reel ring, front half — with the two "grip" hands that grab and spin it. */}
        <g className="so-ringspin">
        <g transform="rotate(-16 100 100)" clipPath={url('front')}>
          <ellipse cx="100" cy="100" rx="86" ry="22" fill="none" stroke="#e8a33a" strokeWidth="9" />
          <ellipse cx="100" cy="100" rx="86" ry="22" fill="none" stroke="#fff0c2" strokeWidth="1" opacity=".7" transform="translate(0 -3)" />
          <ellipse className="so-reel" cx="100" cy="100" rx="86" ry="22" fill="none" stroke="#3a1a06" strokeWidth="4" strokeDasharray="5 6" />
        </g>
        <g transform="rotate(-16 100 100)">
          <circle className="so-grip so-grip-a" cx="14" cy="100" r="9" fill={url('hand')} filter={url('glow')} />
          <circle className="so-grip so-grip-b" cx="186" cy="100" r="9" fill={url('hand')} filter={url('glow')} />
        </g>
        </g>

        {/* Light hands */}
        <circle className="so-hand so-hand-a" cx="30" cy="128" r="9" fill={url('hand')} filter={url('glow')} />
        <circle className="so-hand so-hand-b" cx="170" cy="128" r="9" fill={url('hand')} filter={url('glow')} />

        {/* Spark crown */}
        <path className="so-spark" d="M100 22 L103 33 L114 36 L103 39 L100 50 L97 39 L86 36 L97 33 Z" fill="#fff4cf" filter={url('glow')} />
        <g className="so-think" fill="#ffe3a0">
          <circle cx="148" cy="46" r="3" />
          <circle cx="158" cy="34" r="4.5" />
          <circle cx="172" cy="20" r="6" />
        </g>
      </g>
    </svg>
  );
};

export default SinaOrb;
