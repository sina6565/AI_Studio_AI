/**
 * Pricing region switch (owner, 2026-12-23): every visitor can pick
 * "Iran" (toman, Zarinpal) or "International" (USD, card via Stripe). The UI
 * language only sets the default (fa → Iran, en → International); a choice is
 * remembered in localStorage and shared by every pricing surface on the page.
 */
import { useCallback, useEffect, useState } from 'react';

export type PricingRegion = 'iran' | 'international';
export type PricingCurrency = 'USD' | 'IRT';

export const REGION_KEY = 'sina-pricing-region';
const REGION_EVENT = 'sina:pricing-region';

export const currencyForRegion = (r: PricingRegion): PricingCurrency => (r === 'iran' ? 'IRT' : 'USD');
export const gatewayForRegion = (r: PricingRegion): 'zarinpal' | 'stripe' => (r === 'iran' ? 'zarinpal' : 'stripe');
export const defaultRegion = (locale: string | undefined): PricingRegion => (/^fa\b/i.test(String(locale || '')) ? 'iran' : 'international');

export function storedRegion(): PricingRegion | null {
  try {
    const v = localStorage.getItem(REGION_KEY);
    return v === 'iran' || v === 'international' ? v : null;
  } catch {
    return null;
  }
}

export function saveRegion(r: PricingRegion): void {
  try {
    localStorage.setItem(REGION_KEY, r);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<PricingRegion>(REGION_EVENT, { detail: r }));
}

/** The visitor's region: their saved choice, else the default for the UI language. */
export function usePricingRegion(locale: string | undefined): [PricingRegion, (r: PricingRegion) => void] {
  const [chosen, setChosen] = useState<PricingRegion | null>(() => storedRegion());
  useEffect(() => {
    const on = (e: Event) => setChosen((e as CustomEvent<PricingRegion>).detail);
    window.addEventListener(REGION_EVENT, on);
    return () => window.removeEventListener(REGION_EVENT, on);
  }, []);
  const set = useCallback((r: PricingRegion) => { setChosen(r); saveRegion(r); }, []);
  return [chosen ?? defaultRegion(locale), set];
}
