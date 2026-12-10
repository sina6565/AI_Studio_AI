/**
 * Google AdSense H5 Games Ads (Ad Placement API) loader for rewarded ads.
 * Only used when the backend reports the `adsense-h5` provider as enabled,
 * which needs the owner's approved AdSense account (ADSENSE_CLIENT_ID).
 * https://developers.google.com/ad-placement/apis
 */

type AdBreakFn = (placement: Record<string, unknown>) => void;

declare global {
  interface Window {
    adsbygoogle?: unknown[];
    adBreak?: AdBreakFn;
    adConfig?: AdBreakFn;
  }
}

let loading: Promise<void> | null = null;

export function loadH5Ads(clientId: string, testMode: boolean): Promise<void> {
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    if (!/^ca-pub-\d{6,}$/.test(clientId)) {
      reject(new Error('invalid AdSense client id'));
      return;
    }
    window.adsbygoogle = window.adsbygoogle || [];
    const push: AdBreakFn = (o) => {
      window.adsbygoogle!.push(o);
    };
    window.adBreak = window.adBreak || push;
    window.adConfig = window.adConfig || push;
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
    script.setAttribute('data-ad-client', clientId);
    if (testMode) script.setAttribute('data-adbreak-test', 'on');
    script.onload = () => {
      window.adConfig!({ preloadAdBreaks: 'on', sound: 'on' });
      resolve();
    };
    script.onerror = () => {
      loading = null;
      reject(new Error('ad script blocked'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export type H5RewardOutcome = 'viewed' | 'dismissed' | 'unavailable';

/** Show one rewarded ad. Resolves when the player watched, skipped or no ad was available. */
export function showRewardedH5(name: string): Promise<H5RewardOutcome> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (outcome: H5RewardOutcome) => {
      if (!settled) {
        settled = true;
        resolve(outcome);
      }
    };
    if (!window.adBreak) {
      done('unavailable');
      return;
    }
    window.adBreak({
      type: 'reward',
      name,
      beforeReward: (showAdFn: () => void) => showAdFn(),
      adViewed: () => done('viewed'),
      adDismissed: () => done('dismissed'),
      adBreakDone: () => done('unavailable'),
    });
  });
}
