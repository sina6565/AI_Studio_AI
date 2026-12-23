/**
 * Early-access waitlist for the launch campaign (owner, 2026-12-21).
 * One row per email; nothing is emailed. Stored only, for the team to invite.
 */
import { Schema, model } from 'mongoose';

export const WAITLIST_SOURCES = ['hero', 'launch', 'explore', 'footer', 'other'] as const;
export type WaitlistSource = (typeof WAITLIST_SOURCES)[number];

export interface IWaitlistEntry {
  email: string;
  locale: 'en' | 'fa';
  source: WaitlistSource;
  consent: { accepted: boolean; at: Date };
  /** HMAC-SHA256 of the client IP with a server salt: spots abuse without keeping the raw IP. */
  ipHash?: string;
  userAgent?: string;
  status: 'waiting' | 'invited';
  createdAt?: Date;
  updatedAt?: Date;
}

const waitlistSchema = new Schema<IWaitlistEntry>(
  {
    email: { type: String, required: true, maxlength: 254, unique: true },
    locale: { type: String, enum: ['en', 'fa'], default: 'en' },
    source: { type: String, enum: WAITLIST_SOURCES, default: 'other' },
    consent: { accepted: { type: Boolean, required: true }, at: { type: Date, required: true } },
    ipHash: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 300 },
    status: { type: String, enum: ['waiting', 'invited'], default: 'waiting', index: true },
  },
  { timestamps: true },
);

waitlistSchema.index({ createdAt: -1 });

export default model<IWaitlistEntry>('WaitlistEntry', waitlistSchema);
