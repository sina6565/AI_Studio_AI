/**
 * MongoDB credit store.
 *
 * Atomicity model (works on a standalone mongod and on Atlas M0, no
 * multi-document transactions needed):
 *  1. The balance only moves through one conditional findOneAndUpdate on the
 *     account document (`balance >= amount` for debits; ad-cap / balance-cap
 *     conditions for credits), so it can never go negative and caps hold
 *     under any concurrency.
 *  2. The ledger entry is then inserted with a unique idempotencyKey. If the
 *     insert loses a race to an identical request (E11000), the balance move
 *     is compensated and the caller gets the winning entry back.
 * A crash between (1) and (2) would leave a balance move without an entry;
 * `docs/MONETIZATION.md` describes the reconciliation query for that case.
 */

import { randomUUID } from 'crypto';
import type { QueryFilter } from 'mongoose';
import {
  AdSessionDoc,
  AdSessionModel,
  CreditAccountDoc,
  CreditAccountModel,
  CreditTxDoc,
  CreditTxModel,
  SubscriptionModel,
  UsageCounterModel,
  UsageEventModel,
} from './models';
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
  UsageConsumeResult,
} from './types';

const isDuplicateKey = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && (error as { code?: number }).code === 11000);

function toTx(doc: CreditTxDoc | null): CreditTx | null {
  if (!doc) return null;
  return {
    id: String(doc._id),
    userId: doc.userId,
    type: doc.type as CreditTx['type'],
    amount: doc.amount,
    balanceAfter: doc.balanceAfter,
    idempotencyKey: doc.idempotencyKey,
    jobId: doc.jobId,
    jobType: doc.jobType,
    adSessionId: doc.adSessionId,
    provider: doc.provider,
    meta: doc.meta,
    createdAt: doc.createdAt,
  };
}

function toAccount(doc: CreditAccountDoc | null, userId: string): CreditAccount {
  return {
    userId,
    balance: doc?.balance ?? 0,
    lifetimeEarned: doc?.lifetimeEarned ?? 0,
    lifetimeSpent: doc?.lifetimeSpent ?? 0,
    adDay: doc?.adDay,
    adCount: doc?.adCount ?? 0,
  };
}

function toSession(doc: AdSessionDoc | null): AdSession | null {
  if (!doc) return null;
  return {
    id: String(doc._id),
    userId: doc.userId,
    provider: doc.provider,
    placement: doc.placement,
    nonceHash: doc.nonceHash,
    status: doc.status as AdSession['status'],
    startedAt: doc.startedAt,
    expiresAt: doc.expiresAt,
    claimedAt: doc.claimedAt,
    completedAt: doc.completedAt,
    reward: doc.reward,
    providerRef: doc.providerRef,
    failureReason: doc.failureReason,
    txId: doc.txId,
    gateConsumedAt: doc.gateConsumedAt,
    gateJobId: doc.gateJobId,
  };
}

export class MongoCreditStore implements CreditStore {
  readonly kind = 'mongo' as const;

  private async ensureAccount(userId: string): Promise<void> {
    try {
      await CreditAccountModel.updateOne(
        { userId },
        { $setOnInsert: { userId, balance: 0, lifetimeEarned: 0, lifetimeSpent: 0, adCount: 0 } },
        { upsert: true },
      );
    } catch (error) {
      if (!isDuplicateKey(error)) throw error; // concurrent upsert: the account exists now
    }
  }

  private async insertTx(userId: string, amount: number, balanceAfter: number, input: TxInput): Promise<CreditTx> {
    const doc = await CreditTxModel.create({
      _id: randomUUID(),
      userId,
      amount,
      balanceAfter,
      createdAt: new Date(),
      ...input,
    });
    return toTx(doc.toObject() as CreditTxDoc)!;
  }

  async getAccount(userId: string): Promise<CreditAccount> {
    const doc = await CreditAccountModel.findOne({ userId }).lean<CreditAccountDoc>();
    return toAccount(doc, userId);
  }

  async debit(userId: string, amount: number, input: TxInput): Promise<DebitResult> {
    const existing = await this.findTransaction(input.idempotencyKey);
    if (existing) return { ok: false, reason: 'duplicate', balance: (await this.getAccount(userId)).balance, tx: existing };
    await this.ensureAccount(userId);
    const updated = await CreditAccountModel.findOneAndUpdate(
      { userId, balance: { $gte: amount } },
      { $inc: { balance: -amount, lifetimeSpent: amount } },
      { new: true },
    ).lean<CreditAccountDoc>();
    if (!updated) return { ok: false, reason: 'insufficient', balance: (await this.getAccount(userId)).balance };
    try {
      const tx = await this.insertTx(userId, -amount, updated.balance, input);
      return { ok: true, balance: updated.balance, tx };
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const compensated = await CreditAccountModel.findOneAndUpdate(
        { userId },
        { $inc: { balance: amount, lifetimeSpent: -amount } },
        { new: true },
      ).lean<CreditAccountDoc>();
      const winner = await this.findTransaction(input.idempotencyKey);
      return { ok: false, reason: 'duplicate', balance: compensated?.balance ?? 0, tx: winner! };
    }
  }

  async credit(userId: string, amount: number, input: TxInput, opts: CreditOptions = {}): Promise<CreditResult> {
    const existing = await this.findTransaction(input.idempotencyKey);
    if (existing) return { ok: false, reason: 'duplicate', balance: (await this.getAccount(userId)).balance, tx: existing };
    await this.ensureAccount(userId);

    const filter: QueryFilter<CreditAccountDoc> = { userId };
    const inc: Record<string, number> = { balance: amount, lifetimeEarned: amount };
    if (opts.adCap) {
      // Roll the per-day counter over (idempotent; harmless if two requests race).
      await CreditAccountModel.updateOne(
        { userId, adDay: { $ne: opts.adCap.day } },
        { $set: { adDay: opts.adCap.day, adCount: 0 } },
      );
      filter.adDay = opts.adCap.day;
      filter.adCount = { $lt: opts.adCap.cap };
      inc.adCount = 1;
    }
    if (opts.maxBalanceAfter !== undefined) filter.balance = { $lte: opts.maxBalanceAfter - amount };

    const updated = await CreditAccountModel.findOneAndUpdate(filter, { $inc: inc }, { new: true }).lean<CreditAccountDoc>();
    if (!updated) {
      const acc = await this.getAccount(userId);
      const capped = opts.adCap && acc.adDay === opts.adCap.day && acc.adCount >= opts.adCap.cap;
      return { ok: false, reason: capped ? 'daily_cap' : 'balance_cap', balance: acc.balance };
    }
    try {
      const tx = await this.insertTx(userId, amount, updated.balance, input);
      return { ok: true, balance: updated.balance, tx };
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const undo: Record<string, number> = { balance: -amount, lifetimeEarned: -amount };
      if (opts.adCap) undo.adCount = -1;
      const compensated = await CreditAccountModel.findOneAndUpdate({ userId }, { $inc: undo }, { new: true }).lean<CreditAccountDoc>();
      const winner = await this.findTransaction(input.idempotencyKey);
      return { ok: false, reason: 'duplicate', balance: compensated?.balance ?? 0, tx: winner! };
    }
  }

  async findTransaction(idempotencyKey: string): Promise<CreditTx | null> {
    return toTx(await CreditTxModel.findOne({ idempotencyKey }).lean<CreditTxDoc>());
  }

  async listTransactions(userId: string, limit: number): Promise<CreditTx[]> {
    const docs = await CreditTxModel.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean<CreditTxDoc[]>();
    return docs.map((d) => toTx(d)!);
  }

  async createAdSession(session: AdSession): Promise<void> {
    const { id, ...rest } = session;
    await AdSessionModel.create({ _id: id, ...rest });
  }

  async getAdSession(id: string): Promise<AdSession | null> {
    return toSession(await AdSessionModel.findById(id).lean<AdSessionDoc>());
  }

  async claimAdSession(id: string, nonceHash: string, now: Date, userId?: string): Promise<AdSession | null> {
    const filter: QueryFilter<AdSessionDoc> = { _id: id, nonceHash, status: 'started', expiresAt: { $gt: now } };
    if (userId !== undefined) filter.userId = userId;
    const doc = await AdSessionModel.findOneAndUpdate(
      filter,
      { $set: { status: 'verifying', claimedAt: now } },
      { new: true },
    ).lean<AdSessionDoc>();
    return toSession(doc);
  }

  async finishAdSession(id: string, patch: Partial<AdSession>): Promise<void> {
    const { id: _ignored, ...rest } = patch;
    await AdSessionModel.updateOne({ _id: id }, { $set: rest });
  }

  async reserveProviderRef(id: string, _provider: string, providerRef: string): Promise<boolean> {
    try {
      const res = await AdSessionModel.updateOne({ _id: id, status: 'verifying' }, { $set: { providerRef } });
      return (res.modifiedCount ?? 0) === 1;
    } catch (error) {
      if (isDuplicateKey(error)) return false; // unique (provider, providerRef) index
      throw error;
    }
  }

  async countAdSessionsSince(userId: string, since: Date): Promise<number> {
    return AdSessionModel.countDocuments({ userId, startedAt: { $gte: since } });
  }

  async countOpenAdSessions(userId: string, now: Date): Promise<number> {
    return AdSessionModel.countDocuments({ userId, status: 'started', expiresAt: { $gt: now } });
  }

  async countCompletedAdSessionsSince(userId: string, provider: string, since: Date): Promise<number> {
    // Ad-gate views (mandatory video ad) pay nothing, so they never count against reward caps.
    return AdSessionModel.countDocuments({ userId, provider, status: 'completed', startedAt: { $gte: since }, placement: { $not: /^gate:/ } });
  }

  async consumeAdGate(
    id: string,
    nonceHash: string,
    userId: string,
    placement: string,
    completedAfter: Date,
    jobId: string,
    now: Date,
  ): Promise<AdSession | null> {
    const doc = await AdSessionModel.findOneAndUpdate(
      {
        _id: { $eq: id },
        userId: { $eq: userId },
        nonceHash: { $eq: nonceHash },
        placement: { $eq: placement },
        status: 'completed',
        completedAt: { $gte: completedAfter },
        gateConsumedAt: { $exists: false },
      },
      { $set: { gateConsumedAt: now, gateJobId: jobId } },
      { new: true },
    ).lean<AdSessionDoc>();
    return toSession(doc);
  }

  async releaseAdGate(id: string, jobId: string): Promise<void> {
    await AdSessionModel.updateOne({ _id: { $eq: id }, gateJobId: { $eq: jobId } }, { $unset: { gateConsumedAt: '', gateJobId: '' } });
  }

  async listAdSessions(userId: string, limit: number): Promise<AdSession[]> {
    const docs = await AdSessionModel.find({ userId }).sort({ startedAt: -1 }).limit(limit).lean<AdSessionDoc[]>();
    return docs.map((d) => toSession(d)!);
  }

  async getSubscription(userId: string): Promise<Subscription | null> {
    const doc = await SubscriptionModel.findOne({ userId }).lean<Subscription>();
    return doc ? { ...doc } : null;
  }

  async upsertSubscription(sub: Subscription): Promise<void> {
    await SubscriptionModel.updateOne({ userId: sub.userId }, { $set: { ...sub } }, { upsert: true });
  }

  async consumeUsage(userId: string, period: string, metric: string, amount: number, limit: number, ref: string): Promise<UsageConsumeResult> {
    const existing = await UsageEventModel.findOne({ ref }).lean();
    if (existing && !existing.released) {
      const row = await UsageCounterModel.findOne({ userId, period, metric }).lean();
      return { ok: true, used: row?.used ?? 0, duplicate: true };
    }
    // Make sure the counter row exists, then increment only while within the limit.
    try {
      await UsageCounterModel.updateOne({ userId, period, metric }, { $setOnInsert: { used: 0 } }, { upsert: true });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
    const updated = await UsageCounterModel.findOneAndUpdate(
      { userId, period, metric, used: { $lte: limit - amount } },
      { $inc: { used: amount } },
      { new: true },
    ).lean();
    if (!updated) {
      const row = await UsageCounterModel.findOne({ userId, period, metric }).lean();
      return { ok: false, used: row?.used ?? 0 };
    }
    try {
      await UsageEventModel.updateOne(
        { ref },
        { $set: { userId, period, metric, amount, released: false } },
        { upsert: true },
      );
    } catch (error) {
      // A concurrent call with the same ref won: undo ours.
      await UsageCounterModel.updateOne({ userId, period, metric }, { $inc: { used: -amount } });
      if (!isDuplicateKey(error)) throw error;
      return { ok: true, used: updated.used - amount, duplicate: true };
    }
    return { ok: true, used: updated.used };
  }

  async releaseUsage(ref: string): Promise<void> {
    const ev = await UsageEventModel.findOneAndUpdate({ ref, released: false }, { $set: { released: true } }, { new: true }).lean();
    if (!ev) return;
    await UsageCounterModel.updateOne({ userId: ev.userId, period: ev.period, metric: ev.metric, used: { $gte: ev.amount } }, { $inc: { used: -ev.amount } });
  }

  async getUsage(userId: string, period: string): Promise<Record<string, number>> {
    const rows = await UsageCounterModel.find({ userId, period }).lean();
    const out: Record<string, number> = {};
    for (const r of rows) out[r.metric] = r.used;
    return out;
  }
}
