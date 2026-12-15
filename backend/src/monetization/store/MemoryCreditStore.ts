/**
 * In-process credit store. Every mutating method does its read-check-write
 * without awaiting in between, so concurrent callers in one Node process are
 * serialised by the event loop exactly like a conditional Mongo update.
 * Used by the test-suite and by local API-only runs; never by production.
 */

import { randomUUID } from 'crypto';
import type {
  AdSession,
  CreditAccount,
  CreditOptions,
  CreditResult,
  CreditStore,
  CreditTx,
  DebitResult,
  Subscription,
  TxInput,
} from './types';

export class MemoryCreditStore implements CreditStore {
  readonly kind = 'memory' as const;
  private accounts = new Map<string, CreditAccount>();
  private txs: CreditTx[] = [];
  private txByKey = new Map<string, CreditTx>();
  private sessions = new Map<string, AdSession>();
  private subscriptions = new Map<string, Subscription>();

  private account(userId: string): CreditAccount {
    let acc = this.accounts.get(userId);
    if (!acc) {
      acc = { userId, balance: 0, lifetimeEarned: 0, lifetimeSpent: 0, adCount: 0 };
      this.accounts.set(userId, acc);
    }
    return acc;
  }

  private append(userId: string, amount: number, balanceAfter: number, input: TxInput): CreditTx {
    const tx: CreditTx = Object.freeze({
      id: randomUUID(),
      userId,
      amount,
      balanceAfter,
      createdAt: new Date(),
      ...input,
    }) as CreditTx;
    this.txs.push(tx);
    this.txByKey.set(tx.idempotencyKey, tx);
    return tx;
  }

  async getAccount(userId: string): Promise<CreditAccount> {
    return { ...this.account(userId) };
  }

  async debit(userId: string, amount: number, input: TxInput): Promise<DebitResult> {
    const acc = this.account(userId);
    const existing = this.txByKey.get(input.idempotencyKey);
    if (existing) return { ok: false, reason: 'duplicate', balance: acc.balance, tx: existing };
    if (acc.balance < amount) return { ok: false, reason: 'insufficient', balance: acc.balance };
    acc.balance -= amount;
    acc.lifetimeSpent += amount;
    const tx = this.append(userId, -amount, acc.balance, input);
    return { ok: true, balance: acc.balance, tx };
  }

  async credit(userId: string, amount: number, input: TxInput, opts: CreditOptions = {}): Promise<CreditResult> {
    const acc = this.account(userId);
    const existing = this.txByKey.get(input.idempotencyKey);
    if (existing) return { ok: false, reason: 'duplicate', balance: acc.balance, tx: existing };
    if (opts.maxBalanceAfter !== undefined && acc.balance + amount > opts.maxBalanceAfter) {
      return { ok: false, reason: 'balance_cap', balance: acc.balance };
    }
    if (opts.adCap) {
      if (acc.adDay !== opts.adCap.day) {
        acc.adDay = opts.adCap.day;
        acc.adCount = 0;
      }
      if (acc.adCount >= opts.adCap.cap) return { ok: false, reason: 'daily_cap', balance: acc.balance };
      acc.adCount += 1;
    }
    acc.balance += amount;
    acc.lifetimeEarned += amount;
    const tx = this.append(userId, amount, acc.balance, input);
    return { ok: true, balance: acc.balance, tx };
  }

  async findTransaction(idempotencyKey: string): Promise<CreditTx | null> {
    return this.txByKey.get(idempotencyKey) ?? null;
  }

  async listTransactions(userId: string, limit: number): Promise<CreditTx[]> {
    return this.txs.filter((t) => t.userId === userId).slice(-limit).reverse();
  }

  async createAdSession(session: AdSession): Promise<void> {
    if (this.sessions.has(session.id)) throw new Error('duplicate ad session id');
    this.sessions.set(session.id, { ...session });
  }

  async getAdSession(id: string): Promise<AdSession | null> {
    const s = this.sessions.get(id);
    return s ? { ...s } : null;
  }

  async claimAdSession(id: string, nonceHash: string, now: Date, userId?: string): Promise<AdSession | null> {
    const s = this.sessions.get(id);
    if (!s || s.status !== 'started' || s.nonceHash !== nonceHash) return null;
    if (userId !== undefined && s.userId !== userId) return null;
    if (s.expiresAt.getTime() <= now.getTime()) return null;
    s.status = 'verifying';
    s.claimedAt = now;
    return { ...s };
  }

  async finishAdSession(id: string, patch: Partial<AdSession>): Promise<void> {
    const s = this.sessions.get(id);
    if (s) Object.assign(s, patch);
  }

  async reserveProviderRef(id: string, provider: string, providerRef: string): Promise<boolean> {
    for (const s of this.sessions.values()) {
      if (s.provider === provider && s.providerRef === providerRef) return false;
    }
    const s = this.sessions.get(id);
    if (!s || s.status !== 'verifying') return false;
    s.providerRef = providerRef;
    return true;
  }

  async countAdSessionsSince(userId: string, since: Date): Promise<number> {
    let n = 0;
    for (const s of this.sessions.values()) if (s.userId === userId && s.startedAt >= since) n += 1;
    return n;
  }

  async countOpenAdSessions(userId: string, now: Date): Promise<number> {
    let n = 0;
    for (const s of this.sessions.values()) {
      if (s.userId === userId && s.status === 'started' && s.expiresAt > now) n += 1;
    }
    return n;
  }

  async countCompletedAdSessionsSince(userId: string, provider: string, since: Date): Promise<number> {
    let n = 0;
    for (const s of this.sessions.values()) {
      if (s.userId === userId && s.provider === provider && s.status === 'completed' && s.startedAt >= since) n += 1;
    }
    return n;
  }

  async listAdSessions(userId: string, limit: number): Promise<AdSession[]> {
    return [...this.sessions.values()]
      .filter((s) => s.userId === userId)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
      .slice(0, limit)
      .map((s) => ({ ...s }));
  }

  async getSubscription(userId: string): Promise<Subscription | null> {
    return this.subscriptions.get(userId) ?? null;
  }

  async upsertSubscription(sub: Subscription): Promise<void> {
    this.subscriptions.set(sub.userId, { ...sub });
  }

  /** Test helper. */
  setSubscriptionForTest(sub: Subscription): void {
    this.subscriptions.set(sub.userId, sub);
  }
}
