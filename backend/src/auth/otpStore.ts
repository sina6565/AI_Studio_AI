/**
 * Storage for phone sign-in: pending codes and rate-limit counters.
 *
 * In-memory by default (one backend instance). With PHONE_OTP_REDIS=true the
 * store moves to the backend's Redis (REDIS_URL / REDIS_PASSWORD), so codes and
 * limits are shared across instances and survive a restart. If Redis cannot be
 * reached at start-up the in-memory store stays in charge and a warning is logged.
 */
import { createClient } from 'redis';
import config from '../config';
import logger from '../utils/logger';

export interface OtpStore {
  readonly kind: 'memory' | 'redis';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlMs: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Add 1 and return the new value; the key expires ttlMs after it was created. */
  incr(key: string, ttlMs: number): Promise<number>;
}

export class MemoryOtpStore implements OtpStore {
  readonly kind = 'memory' as const;
  private readonly rows = new Map<string, { value: string; expiresAt: number }>();
  constructor(private readonly clock: () => number = Date.now) {}

  private live(key: string) {
    const row = this.rows.get(key);
    if (row && row.expiresAt <= this.clock()) {
      this.rows.delete(key);
      return undefined;
    }
    return row;
  }

  async get(key: string) { return this.live(key)?.value ?? null; }
  async set(key: string, value: string, ttlMs: number) { this.rows.set(key, { value, expiresAt: this.clock() + Math.max(1, ttlMs) }); }
  async del(key: string) { this.rows.delete(key); }
  async incr(key: string, ttlMs: number) {
    const row = this.live(key);
    const next = (row ? Number(row.value) || 0 : 0) + 1;
    this.rows.set(key, { value: String(next), expiresAt: row ? row.expiresAt : this.clock() + Math.max(1, ttlMs) });
    return next;
  }
  clear() { this.rows.clear(); }
}

/** Minimal node-redis surface used here (easy to fake in tests). */
export interface OtpRedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options: { PX: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
  incr(key: string): Promise<number>;
  pExpire(key: string, ms: number): Promise<unknown>;
}

export class RedisOtpStore implements OtpStore {
  readonly kind = 'redis' as const;
  constructor(private readonly client: OtpRedisClient, private readonly prefix = 'sina:phone-otp:') {}
  async get(key: string) { return this.client.get(this.prefix + key); }
  async set(key: string, value: string, ttlMs: number) { await this.client.set(this.prefix + key, value, { PX: Math.max(1, Math.ceil(ttlMs)) }); }
  async del(key: string) { await this.client.del(this.prefix + key); }
  async incr(key: string, ttlMs: number) {
    const value = await this.client.incr(this.prefix + key);
    if (value === 1) await this.client.pExpire(this.prefix + key, Math.max(1, Math.ceil(ttlMs)));
    return value;
  }
}

let store: OtpStore = new MemoryOtpStore();
let redisClient: ReturnType<typeof createClient> | undefined;

export function otpStore(): OtpStore { return store; }
export function setOtpStore(next: OtpStore | null): void { store = next || new MemoryOtpStore(); }

export function phoneOtpRedisEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PHONE_OTP_REDIS === 'true';
}

export async function initPhoneOtpRedis(): Promise<boolean> {
  if (!phoneOtpRedisEnabled()) return false;
  try {
    redisClient = createClient({
      url: config.redis.url,
      password: config.redis.password,
      socket: { connectTimeout: 5000, reconnectStrategy: (n: number) => Math.min(n * 500, 5000) },
    });
    redisClient.on('error', (e: unknown) => logger.warn(`[PhoneOtp] Redis error: ${e instanceof Error ? e.message : String(e)}`));
    await redisClient.connect();
    store = new RedisOtpStore(redisClient as unknown as OtpRedisClient);
    logger.info('[PhoneOtp] Codes and limits stored in Redis');
    return true;
  } catch (err) {
    logger.warn(`[PhoneOtp] Redis unavailable, keeping codes in memory (single instance): ${err instanceof Error ? err.message : String(err)}`);
    try { if (redisClient?.isOpen) await redisClient.quit(); } catch { /* ignore */ }
    redisClient = undefined;
    store = new MemoryOtpStore();
    return false;
  }
}

export async function closePhoneOtpRedis(): Promise<void> {
  if (redisClient?.isOpen) await redisClient.quit();
  redisClient = undefined;
}
