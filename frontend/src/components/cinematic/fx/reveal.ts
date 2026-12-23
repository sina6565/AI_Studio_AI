import { sfx } from './sfx';

/**
 * App-wide reveal (v3): charts, gauges, stats and panels rise and draw in the
 * first time they scroll into view, with the soft "chart" sound for the
 * chart-like ones (silent unless sound is on; throttled by the sound bus).
 *
 * Progressive: elements are only hidden once an IntersectionObserver exists,
 * so without JS (or in tests / reduced motion) everything simply shows.
 */
export const REVEAL_SELECTOR = [
  '[data-reveal]', '.gp', '.sx-stat', '.stat-value', '.hero-stat', '.wb-stats', '.sh-stats',
  '.hud-gauge', '.cd-gauge', '.sx-progress', '.sg-progress',
].join(', ');

const CHART_SELECTOR = '[data-reveal="chart"], .sx-stat, .stat-value, .hero-stat, .wb-stats, .sh-stats, .hud-gauge, .cd-gauge, .sx-progress, .sg-progress';

/** Is this element chart-like (plays the chart sound when it draws in)? */
export function isChartLike(el: Element): boolean {
  return typeof el.matches === 'function' && el.matches(CHART_SELECTOR);
}

export function installReveal(root: Document = document): () => void {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined' || typeof MutationObserver === 'undefined') return () => undefined;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => undefined;
  const seen = new WeakSet<Element>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        io.unobserve(el);
        el.classList.add('rv-in');
        el.classList.remove('rv-wait');
        if (isChartLike(el)) sfx.cue('chart');
      }
    },
    { threshold: 0.18, rootMargin: '0px 0px -6% 0px' },
  );
  const scan = (node: ParentNode) => {
    node.querySelectorAll?.(REVEAL_SELECTOR).forEach((el) => {
      if (seen.has(el)) return;
      seen.add(el);
      // Already on screen at first paint: show at once (no flash of hidden content above the fold).
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.9 && r.bottom > 0) {
        el.classList.add('rv-in');
        return;
      }
      el.classList.add('rv-wait');
      io.observe(el);
    });
  };
  scan(root);
  const mo = new MutationObserver((records) => {
    for (const rec of records) rec.addedNodes.forEach((n) => { if (n.nodeType === 1) scan(n as Element); });
  });
  mo.observe(root.body, { childList: true, subtree: true });
  return () => {
    io.disconnect();
    mo.disconnect();
  };
}
