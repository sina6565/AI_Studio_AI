/**
 * Per-account failed-login throttle (in-memory, single instance).
 *
 * The IP limiter on /auth stops one client hammering the API; this stops a
 * distributed credential-guessing run against ONE account. It counts failures
 * per normalized email whether or not the account exists, so the lock gives no
 * hint about which emails are registered. A successful login clears the count.
 * Multi-instance deployments should back this with Redis (documented limitation).
 */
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

export const loginThrottle = new LoginThrottle({
  maxFailures: Number(process.env.LOGIN_MAX_FAILURES) > 0 ? Number(process.env.LOGIN_MAX_FAILURES) : 5,
  windowMs: 15 * 60 * 1000,
  maxTracked: 10000,
});
