import { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, type AppStateStatus } from 'react-native';

/**
 * True while decorative motion may run: the app is in the foreground and the
 * user has not asked the system to reduce motion. Screens combine this with
 * their own focus state so animations stop when they are off screen.
 */
export function useMotionAllowed(): boolean {
  const [appState, setAppState] = useState<AppStateStatus>(
    (AppState.currentState as AppStateStatus | null) ?? 'active',
  );
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const appSub = AppState.addEventListener('change', setAppState);
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((value) => {
        if (mounted) setReduceMotion(Boolean(value));
      })
      .catch(() => undefined);
    const motionSub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value: boolean) => {
      setReduceMotion(Boolean(value));
    });
    return () => {
      mounted = false;
      appSub?.remove();
      motionSub?.remove();
    };
  }, []);

  return appState === 'active' && !reduceMotion;
}
