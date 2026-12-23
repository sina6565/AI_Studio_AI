/**
 * Optional Redis backing for the per-account login throttle (off unless LOGIN_THROTTLE_REDIS=true).
 * Uses a dedicated small node-redis client; any failure leaves the in-process throttle in charge.
 */
import { createClient } from 'redis';
import config from '../config';
import logger from '../utils/logger';
import { useRedisForLoginThrottle, ThrottleRedis } from './loginThrottle';

export function loginThrottleRedisEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.LOGIN_THROTTLE_REDIS === 'true';
}

let client: ReturnType<typeof createClient> | undefined;

export async function initLoginThrottleRedis(): Promise<boolean> {
  if (!loginThrottleRedisEnabled()) return false;
  try {
    client = createClient({
      url: config.redis.url,
      password: config.redis.password,
      socket: { connectTimeout: 5000, reconnectStrategy: (n: number) => Math.min(n * 500, 5000) },
    });
    client.on('error', (e: unknown) => logger.warn(`[LoginThrottle] Redis error: ${e instanceof Error ? e.message : String(e)}`));
    await client.connect();
    const adapter: ThrottleRedis = {
      incr: (k) => client!.incr(k),
      expire: (k, s) => client!.expire(k, s),
      ttl: (k) => client!.ttl(k),
      del: (k) => client!.del(k),
      get: (k) => client!.get(k),
    };
    useRedisForLoginThrottle(adapter);
    logger.info('[LoginThrottle] Shared Redis throttle enabled');
    return true;
  } catch (err) {
    logger.warn(`[LoginThrottle] Redis unavailable, using in-process throttle: ${err instanceof Error ? err.message : String(err)}`);
    useRedisForLoginThrottle(undefined);
    return false;
  }
}

export async function closeLoginThrottleRedis(): Promise<void> {
  if (client?.isOpen) await client.quit();
  client = undefined;
}
