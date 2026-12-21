/**
 * Small motion kit for the cinematic universe: reduced-motion + device tier,
 * kinetic (word-by-word, masked) headlines, magnetic buttons and scroll reveals.
 * Everything is CSS-driven (transform/opacity only) so it stays on the compositor.
 */
import React, { useEffect, useRef, useState } from 'react';
import { magnet, motionTier } from './cosmosMotion';

export function useReducedMotion(): boolean {
  const q = '(prefers-reduced-motion: reduce)';
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  const [r, setR] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(q);
    const on = () => setR(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return r;
}

export function useMotionTier(): 'off' | 'lite' | 'full' {
  const reduced = useReducedMotion();
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const narrow = typeof window !== 'undefined' && window.innerWidth < 760;
  return motionTier({ reduced, saveData: nav.connection?.saveData, cores: nav.hardwareConcurrency, memory: nav.deviceMemory, narrow });
}

/** True once the element has scrolled into view (stays true). */
export function useInView<T extends Element>(margin = '0px 0px -10% 0px'): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: margin, threshold: 0.08 });
    io.observe(el);
    return () => io.disconnect();
  }, [margin, seen]);
  return [ref, seen];
}

/**
 * Kinetic headline: each word rises out of its own mask with a stagger.
 * Screen readers get the plain sentence once.
 */
export const KineticText: React.FC<{ text: string; as?: 'h1' | 'h2' | 'p' | 'span'; className?: string; delay?: number; play?: boolean }> = ({ text, as = 'h2', className, delay = 0, play = true }) => {
  const Tag = as;
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <Tag className={`ck-kinetic ${play ? 'is-in' : ''} ${className ?? ''}`} aria-label={text}>
      {words.map((w, i) => (
        <React.Fragment key={`${w}-${i}`}>
          <span className="ck-mask" aria-hidden="true">
            <span className="ck-word" style={{ transitionDelay: `${delay + i * 70}ms` }}>{w}</span>
          </span>
          {i < words.length - 1 ? ' ' : null}
        </React.Fragment>
      ))}
    </Tag>
  );
};

/** A button or link that leans toward the pointer and springs back. */
export function useMagnetic<T extends HTMLElement>(strength = 10): React.RefObject<T> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window.matchMedia !== 'function') return undefined;
    if (!window.matchMedia('(pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const m = magnet(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), r.width, r.height, strength);
      el.style.transform = `translate3d(${m.x}px, ${m.y}px, 0)`;
    };
    const leave = () => { el.style.transform = ''; };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, [strength]);
  return ref;
}

/** Section that reveals its children with a masked wipe as it scrolls in. */
export const Reveal: React.FC<{ children: React.ReactNode; className?: string; as?: 'div' | 'section' | 'li' }> = ({ children, className, as = 'div' }) => {
  const [ref, seen] = useInView<HTMLDivElement>();
  const Tag = as as 'div';
  return <Tag ref={ref} className={`ck-reveal ${seen ? 'is-in' : ''} ${className ?? ''}`}>{children}</Tag>;
};

/** Number formatting in the page language (Persian digits in FA). */
export const fmt = (n: number, lang: string): string => new Intl.NumberFormat(lang.startsWith('fa') ? 'fa-IR' : 'en-US').format(n);
