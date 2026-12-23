/**
 * Per-account failed-login throttle (in-memory, single instance).
 *
 * The IP limiter on /auth stops one client hammering the API; this stops a
 * distributed credential-guessing run against ONE account. It counts failures
 * per normalized email whether or not the account exists, so the lock gives no
 * hint about which emails are registered. A successful login clears the count.
 * For multi-instance deployments set LOGIN_THROTTLE_REDIS=true (see SharedLoginThrottle below).
 */
import crypto from 'crypto';

export interface LoginThrottleOptions {
  maxFailures: number;
  windowMs: number;
  maxTracked: number;
  now?: () => number;
}

interface Entry { failures: number; firstAt: number; }

export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();
  private readonly now: () => number;

  constructor(private readonly opts: LoginThrottleOptions) {
    this.now = opts.now ?? Date.now;
  }

  private live(key: string): Entry | undefined {
    const e = this.entries.get(key);
    if (!e) return undefined;
    if (this.now() - e.firstAt >= this.opts.windowMs) {
      this.entries.delete(key);
      return undefined;
    }
    return e;
  }

  /** Seconds until the account may try again, or 0 when it may try now. */
  retryAfterSeconds(key: string): number {
    const e = this.live(key);
    if (!e || e.failures < this.opts.maxFailures) return 0;
    return Math.max(1, Math.ceil((e.firstAt + this.opts.windowMs - this.now()) / 1000));
  }

  recordFailure(key: string): void {
    const e = this.live(key);
    if (e) { e.failures += 1; return; }
    if (this.entries.size >= this.opts.maxTracked) {
      // Bounded memory: drop the oldest tracked account (Map keeps insertion order).
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { failures: 1, firstAt: this.now() });
  }

  recordSuccess(key: string): void {
    this.entries.delete(key);
  }

  reset(): void {
    this.entries.clear();
  }
}

const loginThrottleMaxFailures = Number(process.env.LOGIN_MAX_FAILURES) > 0 ? Number(process.env.LOGIN_MAX_FAILURES) : 5;
const loginThrottleWindowMs = 15 * 60 * 1000;

export const loginThrottle = new LoginThrottle({
  maxFailures: loginThrottleMaxFailures,
  windowMs: loginThrottleWindowMs,
  maxTracked: 10000,
});

/** The few Redis commands the shared throttle needs (node-redis v4 and ioredis both satisfy it). */
export interface ThrottleRedis {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  ttl(key: string): Promise<number>;
  del(key: string): Promise<unknown>;
  get(key: string): Promise<string | null>;
}

export interface SharedThrottleOptions {
  maxFailures: number;
  windowMs: number;
  prefix?: string;
  onError?: (err: unknown) => void;
}

/**
 * Failed-login throttle that is shared across API instances when a Redis client is supplied.
 *
 * Redis holds one counter per account, keyed by a SHA-256 of the normalized email (no addresses are
 * stored in Redis) with a TTL equal to the window. If Redis is absent or errors, it falls back to the
 * in-process LoginThrottle, so a Redis outage degrades the lock to per-instance instead of blocking
 * sign-in. The in-process counter is always updated too, so a lock survives a short Redis blip.
 */
export class SharedLoginThrottle {
  constructor(
    private readonly local: LoginThrottle,
    private readonly redis: ThrottleRedis | undefined,
    private readonly opts: SharedThrottleOptions,
  ) {}

  private key(account: string): string {
    return `${this.opts.prefix ?? 'sina:login-fail:'}${crypto.createHash('sha256').update(account).digest('hex')}`;
  }

  async retryAfterSeconds(account: string): Promise<number> {
    const localWait = this.local.retryAfterSeconds(account);
    if (!this.redis) return localWait;
    try {
      const raw = await this.redis.get(this.key(account));
      const failures = raw ? Number(raw) : 0;
      if (failures < this.opts.maxFailures) return localWait;
      const ttl = await this.redis.ttl(this.key(account));
      const remote = ttl > 0 ? ttl : Math.ceil(this.opts.windowMs / 1000);
      return Math.max(localWait, remote);
    } catch (err) {
      this.opts.onError?.(err);
      return localWait;
    }
  }

  async recordFailure(account: string): Promise<void> {
    this.local.recordFailure(account);
    if (!this.redis) return;
    try {
      const k = this.key(account);
      const n = await this.redis.incr(k);
      if (n === 1) await this.redis.expire(k, Math.ceil(this.opts.windowMs / 1000));
    } catch (err) {
      this.opts.onError?.(err);
    }
  }

  async recordSuccess(account: string): Promise<void> {
    this.local.recordSuccess(account);
    if (!this.redis) return;
    try {
      await this.redis.del(this.key(account));
    } catch (err) {
      this.opts.onError?.(err);
    }
  }
}

let sharedRedis: ThrottleRedis | undefined;

/** Called once at startup when LOGIN_THROTTLE_REDIS=true and Redis is configured. */
export function useRedisForLoginThrottle(client: ThrottleRedis | undefined): void {
  sharedRedis = client;
  loginGuard = new SharedLoginThrottle(loginThrottle, sharedRedis, {
    maxFailures: loginThrottleMaxFailures, windowMs: loginThrottleWindowMs,
  });
}

export let loginGuard: SharedLoginThrottle = new SharedLoginThrottle(loginThrottle, undefined, {
  maxFailures: loginThrottleMaxFailures, windowMs: loginThrottleWindowMs,
});
