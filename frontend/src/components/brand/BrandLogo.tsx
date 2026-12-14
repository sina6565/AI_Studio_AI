import React from 'react';
import { Link } from 'react-router-dom';

/**
 * The SINA AI STUDIO lockup used across the app: the main mark (black-chrome S
 * with gold glow) next to the wordmark. The image path is the one swappable
 * brand source for the app shell: replace the file, or point BRAND_MARK_SRC
 * at the new asset when the official logo files land.
 */
export const BRAND_MARK_SRC = '/brand/sina-mark-256.webp';
export const BRAND_MARK_FALLBACK = '/brand/sina-mark-256.webp';
export const BRAND_MARK_LARGE_SRC = '/brand/sina-mark-512.webp';
export const BRAND_NAME = 'SINA AI STUDIO';

export interface BrandLogoProps {
  size?: number;
  to?: string;
  showWordmark?: boolean;
  className?: string;
}

const BrandLogo: React.FC<BrandLogoProps> = ({ size = 40, to, showWordmark = true, className = '' }) => {
  const body = (
    <span className={`sx-logo ${className}`.trim()} dir="ltr">
      <img
        className="sx-logo-mark"
        src={BRAND_MARK_SRC}
        alt={showWordmark ? '' : BRAND_NAME}
        aria-hidden={showWordmark ? true : undefined}
        width={size}
        height={size}
        decoding="async"
        draggable={false}
        onError={(event) => {
          const img = event.currentTarget;
          if (!img.src.endsWith(BRAND_MARK_FALLBACK)) img.src = BRAND_MARK_FALLBACK;
        }}
      />
      {showWordmark && (
        <span className="sx-logo-word" aria-label={BRAND_NAME}>
          <span className="sx-logo-sina">SINA</span>
          <span className="sx-logo-studio">AI STUDIO</span>
        </span>
      )}
    </span>
  );
  return to ? <Link to={to} className="sx-logo-link" aria-label={BRAND_NAME}>{body}</Link> : body;
};

export default BrandLogo;
