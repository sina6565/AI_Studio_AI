import { useEffect, useState } from 'react';
import { countdown, LAUNCH_DATE, type Countdown } from './campaign';

/** Live countdown to the launch, ticking once a second. */
export function useCountdown(launch: Date = LAUNCH_DATE): Countdown {
  const [value, setValue] = useState(() => countdown(new Date(), launch));
  useEffect(() => {
    const id = window.setInterval(() => setValue(countdown(new Date(), launch)), 1000);
    return () => window.clearInterval(id);
  }, [launch]);
  return value;
}
