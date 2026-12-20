import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import api from '../services/api';

/** How often to re-check the backend while the app is in the foreground. */
export const CONNECTION_POLL_MS = 20000;

/**
 * Tracks whether the SINA backend is reachable. Probes the health endpoint on
 * mount, on a timer while the app is active, and whenever the app returns to the
 * foreground. Only a network-level failure counts as offline: any HTTP answer,
 * even an error status, proves the server is reachable.
 */
export function useConnectionStatus(pollMs: number = CONNECTION_POLL_MS) {
  const [online, setOnline] = useState(true);
  const [checking, setChecking] = useState(false);
  const alive = useRef(true);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      await api.healthCheck();
      if (alive.current) setOnline(true);
    } catch (err) {
      const hasResponse = Boolean((err as { response?: unknown } | null)?.response);
      if (alive.current) setOnline(hasResponse);
    } finally {
      if (alive.current) setChecking(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const first = setTimeout(check, 0);
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') check();
    }, pollMs);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      alive.current = false;
      clearTimeout(first);
      clearInterval(timer);
      sub.remove();
    };
  }, [check, pollMs]);

  return { online, checking, retry: check };
}
