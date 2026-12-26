import React, { Suspense, useEffect, useState } from 'react';
import type { GuideChip } from './guideScript';
import { OPEN_GUIDE_EVENT } from './guideBus';

const SinaGuide = React.lazy(() => import('./SinaGuide'));

/**
 * Loads the SINA guide only after the page is idle, in its own chunk, so it
 * never competes with the landing's LCP image or the first interaction.
 */
const GuideMount: React.FC<{ routeFor?: (chip: GuideChip) => string; delayMs?: number }> = ({ routeFor, delayMs = 1800 }) => {
  const [ready, setReady] = useState(false);
  // An explicit "open the guide" request mounts it at once.
  useEffect(() => {
    const now = () => setReady(true);
    window.addEventListener(OPEN_GUIDE_EVENT, now);
    return () => window.removeEventListener(OPEN_GUIDE_EVENT, now);
  }, []);
  useEffect(() => {
    let idle: number | undefined;
    const timer = window.setTimeout(() => {
      const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
      if (w.requestIdleCallback) idle = w.requestIdleCallback(() => setReady(true), { timeout: 2500 });
      else setReady(true);
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
      const w = window as Window & { cancelIdleCallback?: (h: number) => void };
      if (idle !== undefined && w.cancelIdleCallback) w.cancelIdleCallback(idle);
    };
  }, [delayMs]);
  if (!ready) return null;
  return <Suspense fallback={null}><SinaGuide routeFor={routeFor} /></Suspense>;
};

export default GuideMount;
