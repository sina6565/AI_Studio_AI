import { useEffect, useRef, useState } from 'react';
import { chipPoint } from './stageMath';

/**
 * A world's features as glass chips orbiting a slowly turning glass platform
 * (owner, 2026-12-19: no numbered lists). One rAF loop writes the chip
 * transforms; it runs only while `active` (on screen, motion allowed).
 * The chips are a real list for screen readers.
 */
export function FeatureOrbit({ items, glyphs, active, rtl, label, children }: {
  items: string[];
  glyphs: string[];
  active: boolean;
  rtl: boolean;
  label: string;
  children?: React.ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [size, setSize] = useState({ w: 520, h: 300 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const measure = () => setSize({ w: el.clientWidth || 520, h: el.clientHeight || 300 });
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const rx = Math.max(110, size.w * 0.4);
    const ry = Math.max(34, size.h * 0.17);
    const place = (time: number) => {
      chipRefs.current.forEach((el, i) => {
        if (!el) return;
        const p = chipPoint(i, items.length, time, rx, ry, rtl);
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${p.scale.toFixed(3)})`;
        el.style.opacity = p.opacity.toFixed(3);
        el.style.zIndex = String(p.z);
        el.dataset.far = p.depth < -0.2 ? 'true' : 'false';
      });
    };
    place(6);
    if (!active) return undefined;
    let raf = 0;
    let elapsed = 6;
    let last = performance.now();
    const tick = (now: number) => {
      elapsed += Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!document.hidden) place(elapsed);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, items.length, rtl, size]);

  return (
    <div className={`fo ${active ? 'is-active' : ''}`} ref={boxRef}>
      <div className="fo-platform" aria-hidden="true">
        <span className="fo-disc" />
        <span className="fo-ring" />
        <span className="fo-ring fo-ring-2" />
        <span className="fo-beam" />
      </div>
      <div className="fo-hero">{children}</div>
      <ul className="fo-chips" aria-label={label}>
        {items.map((s, i) => (
          <li key={s} ref={(el) => { chipRefs.current[i] = el; }} className="fo-chip">
            <span className="fo-chip-ic" aria-hidden="true">{glyphs[i] ?? '✦'}</span>
            <span className="fo-chip-tx">{s}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default FeatureOrbit;
