import { useCallback, useEffect, useState } from 'react';
import apiClient from '../../services/api';
import { creditsApi, type MyPlan, type PlanInfo, type PlusFeature } from '../../services/credits';

export interface PlanState {
  loading: boolean;
  plan: MyPlan | null;
  info: PlanInfo | null;
  /** True when the caller may use the feature (Plus, an active pass, gating off, or plan unknown). */
  entitled: (f: PlusFeature) => boolean;
  refresh: () => Promise<void>;
}

/**
 * The caller's plan and entitlements. Fails open: when the plan can't be read
 * the UI does not lock anything, because the backend enforces the gate on
 * every job anyway (PLUS_REQUIRED, 402).
 */
export function usePlan(): PlanState {
  const loggedIn = Boolean(apiClient.getToken());
  const [loading, setLoading] = useState(loggedIn);
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [info, setInfo] = useState<PlanInfo | null>(null);

  const refresh = useCallback(async () => {
    const [p, i] = await Promise.all([
      loggedIn ? Promise.resolve(creditsApi.myPlan()).catch(() => null) : Promise.resolve(null),
      Promise.resolve(creditsApi.plans()).catch(() => null),
    ]);
    setPlan(p ?? null);
    setInfo(i ?? null);
  }, [loggedIn]);

  useEffect(() => {
    let alive = true;
    refresh().finally(() => {
      if (alive) setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [refresh]);

  const entitled = (f: PlusFeature) => {
    if (!plan) return true;
    if (!plan.gatingEnabled) return true;
    return plan.entitlements?.[f] !== false;
  };
  return { loading, plan, info, entitled, refresh };
}

/** Which world art and copy a Plus feature uses. */
export const FEATURE_WORLD: Record<PlusFeature, 'game' | 'web' | 'character' | 'threeD'> = {
  game_build: 'game',
  website_build: 'web',
  character_3d: 'character',
  asset_3d: 'threeD',
};
