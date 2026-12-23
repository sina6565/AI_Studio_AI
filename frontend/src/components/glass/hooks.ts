import { useEffect, useState, type RefObject } from 'react';
import { tiltFor } from './orbit';

export function useMedia(query: string): boolean {
  const get = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false);
  const [m, setM] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [query]);
  return m;
}

export type GlassTier = 'high' | 'low';

/** Low tier: few cores, little memory or Data Saver — lighter blur, no orbit loop, no grain. */
export function glassTier(): GlassTier {
  if (typeof navigator === 'undefined') return 'low';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return 'low';
  if ((nav.hardwareConcurrency ?? 8) <= 2) return 'low';
  if ((nav.deviceMemory ?? 8) <= 2) return 'low';
  return 'high';
}

/**
 * Adds data-in="true" to every [data-gl-reveal] inside `root` as it scrolls into view (once).
 * Nodes that mount later (language switch, lazy parts) are picked up by a MutationObserver.
 */
export function useReveal(root: RefObject<HTMLElement>): void {
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const pending = () => [...el.querySelectorAll<HTMLElement>('[data-gl-reveal]:not([data-in="true"])')];
    if (typeof IntersectionObserver === 'undefined') {
      const show = () => pending().forEach((i) => { i.dataset.in = 'true'; });
      show();
      return undefined;
    }
    const seen = new WeakSet<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          (e.target as HTMLElement).dataset.in = 'true';
          io.unobserve(e.target);
        }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    const scan = () => pending().forEach((i) => {
      if (seen.has(i)) return;
      seen.add(i);
      io.observe(i);
    });
    scan();
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(scan) : undefined;
    mo?.observe(el, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo?.disconnect();
    };
  }, [root]);
}

/**
 * Pointer tilt + specular sheen for glass cards: writes --rx/--ry (deg) and
 * --mx/--my (%) on the element, damped in rAF. Off for touch and reduced motion.
 */
export function useTilt(ref: RefObject<HTMLElement>, enabled: boolean, max = 8): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return undefined;
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let active = false;
    const loop = () => {
      cx += (tx - cx) * 0.14;
      cy += (ty - cy) * 0.14;
      const { rx, ry } = tiltFor(cx, cy, max);
      el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      el.style.setProperty('--mx', `${((cx + 1) * 50).toFixed(1)}%`);
      el.style.setProperty('--my', `${((cy + 1) * 50).toFixed(1)}%`);
      if (active || Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) raf = requestAnimationFrame(loop);
      else raf = 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      ty = ((e.clientY - r.top) / r.height) * 2 - 1;
      active = true;
      el.dataset.hover = 'true';
      kick();
    };
    const leave = () => {
      tx = 0;
      ty = 0;
      active = false;
      el.dataset.hover = 'false';
      kick();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, [ref, enabled, max]);
}
