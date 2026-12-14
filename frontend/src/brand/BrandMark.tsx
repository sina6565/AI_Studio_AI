import { BRAND } from './logo';

export interface BrandMarkProps {
  /** Rendered height in px (width follows the mark's aspect). */
  size?: number;
  className?: string;
  /** Accessible name; omit for a decorative mark next to the visible wordmark. */
  title?: string;
  variant?: 'mark' | 'lockup';
  eager?: boolean;
}

/** The official SINA AI STUDIO logo, read from the single brand source (./logo). */
export function BrandMark({ size = 40, className = '', title, variant = 'mark', eager = false }: BrandMarkProps) {
  const lockup = variant === 'lockup';
  const src = lockup ? BRAND.lockup : size > 120 ? BRAND.mark : BRAND.markSmall;
  const aspect = lockup ? BRAND.lockupAspect : BRAND.markAspect;
  return (
    <img
      className={`sina-brand-mark ${lockup ? 'is-lockup' : ''} ${className}`}
      src={src}
      alt={title ?? ''}
      aria-hidden={title ? undefined : true}
      width={Math.round(size * aspect)}
      height={size}
      decoding="async"
      loading={eager ? 'eager' : 'lazy'}
      draggable={false}
    />
  );
}

export default BrandMark;
