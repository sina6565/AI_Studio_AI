import { useId } from 'react';

/**
 * SINA film-reel mark — original vector artwork drawn for SINA AI STUDIO.
 *
 * The "S" is a single strip of cinema film: a gold body, sprocket holes punched
 * along both edges and frames running down the middle. Built from layered
 * strokes of one path, so it stays crisp at any size and costs no image request.
 */
export const REEL_PATH = 'M88 25 C72 9 30 12 31 37 C32 59 87 55 89 80 C91 106 47 112 29 94';

export interface SinaReelMarkProps {
  size?: number;
  className?: string;
  /** Adds the slow light sweep along the strip (respects reduced motion via CSS). */
  animated?: boolean;
  title?: string;
}

export function SinaReelMark({ size = 40, className = '', animated = false, title }: SinaReelMarkProps) {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gold = `sg-${raw}`;
  const film = `sf-${raw}`;
  const shine = `ss-${raw}`;
  return (
    <svg
      className={`sina-reel-mark ${animated ? 'is-animated' : ''} ${className}`}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff4cf" />
          <stop offset="0.28" stopColor="#ffd36b" />
          <stop offset="0.55" stopColor="#f29a1d" />
          <stop offset="0.78" stopColor="#ffd884" />
          <stop offset="1" stopColor="#a85a08" />
        </linearGradient>
        <linearGradient id={film} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1603" />
          <stop offset="1" stopColor="#120801" />
        </linearGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="none" strokeLinecap="butt" strokeLinejoin="round">
        {/* strip body */}
        <path d={REEL_PATH} stroke={`url(#${gold})`} strokeWidth="25" />
        {/* sprocket holes: punched across, then the middle is covered again */}
        <path d={REEL_PATH} stroke="#140a01" strokeWidth="20" strokeDasharray="3 4" />
        <path d={REEL_PATH} stroke={`url(#${gold})`} strokeWidth="12.5" />
        {/* film frames */}
        <path d={REEL_PATH} stroke={`url(#${film})`} strokeWidth="9.5" />
        <path d={REEL_PATH} stroke="#ffcf6a" strokeOpacity="0.85" strokeWidth="9.5" strokeDasharray="1.3 9" />
        {/* specular sweep */}
        <path className="sina-reel-shine" d={REEL_PATH} stroke={`url(#${shine})`} strokeWidth="25" strokeOpacity="0.35" strokeDasharray="18 260" />
      </g>
    </svg>
  );
}

export default SinaReelMark;
