/**
 * SINA motion helpers (2026-12-25). Pure maths is exported for tests; DOM helpers degrade safely.
 * Tokens and classes live in motion.css.
 */
import { useEffect, useRef, useState } from 'react';

export interface Spring { stiffness: number; damping: number; mass?: number }
export const SPRING_SNAPPY: Spring = { stiffness: 260, damping: 20 };
export const SPRING_SOFT: Spring = { stiffness: 170, damping: 26 };

/** Position of a unit spring (0 → 1, starting at rest) after `t` seconds. */
export function springAt(t: number, s: Spring): number {
  const m = s.mass ?? 1;
  const w0 = Math.sqrt(s.stiffness / m);
  const zeta = s.damping / (2 * Math.sqrt(s.stiffness * m));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  }
  return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
}

/** A CSS linear() easing sampled from a spring over `seconds` (the tail is snapped to 1). */
export function springCurve(s: Spring, seconds = 0.6, samples = 22): string {
  const pts: string[] = [];
  for (let i = 0; i < samples; i += 1) pts.push(String(Number(springAt((i / samples) * seconds, s).toFixed(4))));
  return `linear(${pts.join(', ')}, 1)`;
}

/** Stagger delay for item `i` of `n`, capped so long lists never wait forever (ms). */
export function staggerDelay(i: number, step = 70, cap = 560): number {
  return Math.min(cap, Math.max(0, i) * step);
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** True once the element has scrolled into view (or at once without IntersectionObserver). */
export function useInView<T extends Element>(margin = '0px 0px -12% 0px'): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setInView(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [inView, margin]);
  return [ref, inView];
}

type Doc = Document & { startViewTransition?: (cb: () => void) => unknown };

/**
 * Run a DOM-changing callback inside a View Transition when the browser has one and motion is
 * welcome; otherwise just run it. Used for shared-element zooms (planet → world hero).
 */
export function withViewTransition(cb: () => void): void {
  const d = typeof document !== 'undefined' ? (document as Doc) : null;
  if (!d || typeof d.startViewTransition !== 'function' || prefersReducedMotion()) { cb(); return; }
  try { d.startViewTransition(cb); } catch { cb(); }
}
