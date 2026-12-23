import { useCallback, useEffect, useState } from 'react';
import api, { type MyPlan, type PlanInfo, type PlusFeature } from '../services/api';

/**
 * The signed-in user's plan. Fails open (nothing locked) when the plan can't
 * be read: the backend still enforces Plus on every job.
 */
export function usePlan(authenticated: boolean) {
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [loading, setLoading] = useState(authenticated);

  const load = useCallback(async (): Promise<[MyPlan | null, PlanInfo | null]> => {
    // Promise.resolve().then() also tolerates partial API stubs that return nothing.
    const getMine = typeof api.getMyPlan === 'function' && authenticated
      ? Promise.resolve().then(() => api.getMyPlan()).then((v) => v ?? null, () => null)
      : Promise.resolve(null);
    const getInfo = typeof api.getPlans === 'function'
      ? Promise.resolve().then(() => api.getPlans()).then((v) => v ?? null, () => null)
      : Promise.resolve(null);
    return Promise.all([getMine, getInfo]);
  }, [authenticated]);

  const refresh = useCallback(async () => {
    const [mine, all] = await load();
    setPlan(mine);
    setInfo(all);
  }, [load]);

  useEffect(() => {
    let alive = true;
    load().then(([mine, all]) => {
      if (!alive) return;
      setPlan(mine);
      setInfo(all);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [load]);

  const locked = (f: PlusFeature | undefined): boolean => {
    if (!f || !plan || !plan.gatingEnabled) return false;
    return plan.entitlements?.[f] === false;
  };
  return { plan, info, loading, locked, refresh };
}
