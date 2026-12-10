/**
 * Mongoose models for the credits ledger, ad sessions and subscriptions.
 */

import { Schema, model, models, Model } from 'mongoose';

export interface CreditAccountDoc {
  userId: string;
  balance: number;
  lifetimeEarned: number;
  lifetimeSpent: number;
  adDay?: string;
  adCount: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const creditAccountSchema = new Schema<CreditAccountDoc>(
  {
    userId: { type: String, required: true, unique: true },
    balance: { type: Number, required: true, default: 0, min: 0 },
    lifetimeEarned: { type: Number, default: 0 },
    lifetimeSpent: { type: Number, default: 0 },
    adDay: { type: String },
    adCount: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'credit_accounts' },
);

export interface CreditTxDoc {
  _id: string;
  userId: string;
  type: string;
  amount: number;
  balanceAfter: number;
  idempotencyKey: string;
  jobId?: string;
  jobType?: string;
  adSessionId?: string;
  provider?: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
}

const creditTxSchema = new Schema<CreditTxDoc>(
  {
    _id: { type: String },
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      required: true,
      enum: ['daily_grant', 'ad_reward', 'spend', 'refund', 'admin_adjust', 'signup_bonus'],
    },
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    idempotencyKey: { type: String, required: true, unique: true },
    jobId: { type: String, index: true, sparse: true },
    jobType: String,
    adSessionId: String,
    provider: String,
    meta: { type: Schema.Types.Mixed },
    createdAt: { type: Date, default: () => new Date(), index: true },
  },
  { collection: 'credit_transactions', versionKey: false },
);

// Append-only ledger: refuse every update/delete path Mongoose exposes.
const appendOnly = function appendOnly(): never {
  throw new Error('credit_transactions is append-only');
};
for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'findOneAndDelete',
  'replaceOne',
  'deleteOne',
  'deleteMany',
] as const) {
  creditTxSchema.pre(op as any, appendOnly as any);
}

export interface AdSessionDoc {
  _id: string;
  userId: string;
  provider: string;
  placement: string;
  nonceHash: string;
  status: string;
  startedAt: Date;
  expiresAt: Date;
  claimedAt?: Date;
  completedAt?: Date;
  reward: number;
  providerRef?: string;
  failureReason?: string;
  txId?: string;
}

const adSessionSchema = new Schema<AdSessionDoc>(
  {
    _id: { type: String },
    userId: { type: String, required: true, index: true },
    provider: { type: String, required: true },
    placement: { type: String, default: 'earn_credits' },
    nonceHash: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ['started', 'verifying', 'completed', 'rejected', 'expired'],
    },
    startedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    claimedAt: Date,
    completedAt: Date,
    reward: { type: Number, required: true },
    providerRef: { type: String },
    failureReason: String,
    txId: String,
  },
  { collection: 'ad_sessions', versionKey: false },
);
adSessionSchema.index({ userId: 1, startedAt: -1 });
// One provider reward (AdMob transaction_id, Tapsell suggestionId) pays once.
adSessionSchema.index(
  { provider: 1, providerRef: 1 },
  { unique: true, partialFilterExpression: { providerRef: { $type: 'string' } } },
);
// Housekeeping: drop sessions 30 days after they expired.
adSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

export interface SubscriptionDoc {
  userId: string;
  plan: 'free' | 'plus';
  status: 'active' | 'canceled' | 'past_due';
  provider?: string;
  providerRef?: string;
  currentPeriodEnd?: Date;
  updatedAt: Date;
}

const subscriptionSchema = new Schema<SubscriptionDoc>(
  {
    userId: { type: String, required: true, unique: true },
    plan: { type: String, enum: ['free', 'plus'], required: true, default: 'free' },
    status: { type: String, enum: ['active', 'canceled', 'past_due'], required: true, default: 'active' },
    provider: String,
    providerRef: String,
    currentPeriodEnd: Date,
  },
  { timestamps: true, collection: 'subscriptions' },
);

function getModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (models[name] as Model<T>) || model<T>(name, schema);
}

export const CreditAccountModel = getModel<CreditAccountDoc>('CreditAccount', creditAccountSchema);
export const CreditTxModel = getModel<CreditTxDoc>('CreditTransaction', creditTxSchema);
export const AdSessionModel = getModel<AdSessionDoc>('AdSession', adSessionSchema);
export const SubscriptionModel = getModel<SubscriptionDoc>('Subscription', subscriptionSchema);

export const monetizationModels = [CreditAccountModel, CreditTxModel, AdSessionModel, SubscriptionModel];
