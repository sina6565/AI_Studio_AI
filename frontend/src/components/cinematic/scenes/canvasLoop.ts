import { useEffect, useRef, type RefObject } from 'react';

export type DrawFn = (g: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number) => void;

/** True in unit tests (jsdom has no 2D canvas). */
export const noCanvas = (): boolean => typeof navigator === 'undefined' || /jsdom/i.test(navigator.userAgent);

const reduced = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Runs a Canvas 2D animation for a decorative scene:
 * DPR-capped (1.5), resized with its box, paused while off-screen or the tab
 * is hidden, and frozen on one frame for reduced motion. A no-op in jsdom.
 * Returns a ref that is true while the scene is on screen (for sound cues).
 */
export function useCanvasLoop(canvasRef: RefObject<HTMLCanvasElement>, draw: DrawFn, maxDpr = 1.5): RefObject<boolean> {
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const visibleRef = useRef(false);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || noCanvas()) return undefined;
    let g: CanvasRenderingContext2D | null = null;
    try {
      g = canvas.getContext('2d');
    } catch {
      g = null;
    }
    if (!g) return undefined;
    const ctx = g;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    const still = reduced();
    let raf = 0;
    let running = false;
    let t = 0;
    let last = 0;
    const frame = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      // Cinematic mode keeps worlds mounted but hidden until the camera enters them.
      if (!canvas.closest('[data-visible="false"]')) {
        t += dt;
        drawRef.current(ctx, w, h, t, dt);
      }
      if (running) raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (running || still) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    if (still) {
      t = 3.2;
      drawRef.current(ctx, w, h, t, 0);
    }
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([e]) => {
        visibleRef.current = e.isIntersecting;
        if (e.isIntersecting && !document.hidden) start();
        else stop();
      }, { threshold: 0.05 })
      : null;
    if (io) io.observe(canvas);
    else start();
    const onVis = () => (document.hidden ? stop() : visibleRef.current && start());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [canvasRef, maxDpr]);
  return visibleRef;
}
