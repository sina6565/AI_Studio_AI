import React from 'react';
import { Link } from 'react-router-dom';
import { BRAND } from '../../brand/logo';

/**
 * The SINA AI STUDIO lockup used across the app: the official mark
 * (black-chrome S with gold glow) next to the gold wordmark. Paths come from
 * the single brand source (src/brand/logo.ts), so swapping the logo there
 * swaps it here too.
 */
export const BRAND_MARK_SRC = BRAND.markSmall;
export const BRAND_MARK_FALLBACK = '/brand/sina-mark-256.webp';
export const BRAND_MARK_LARGE_SRC = BRAND.mark;
export const BRAND_NAME = BRAND.name;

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
        width={Math.round(size * BRAND.markAspect)}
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
