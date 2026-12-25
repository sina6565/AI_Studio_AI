/**
 * User Schema and Model
 */

import { Schema, model, Document } from 'mongoose';
import { IUser, UserRole } from '../../types';

interface UserDocument extends Omit<IUser, 'id'>, Document {}

const userSchema = new Schema<UserDocument>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email format'],
    },
    /** Canonical inbox key (lower-case; Gmail dots/+tag removed) so one mailbox = one account. */
    emailCanonical: {
      type: String,
      unique: true,
      sparse: true,
    },
    username: {
      type: String,
      required: true,
      unique: true,
      minlength: 3,
      maxlength: 50,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    apiKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },
    /** Telegram user id linked via the bot deep link; unique so one Telegram account = one SINA account. */
    telegramId: {
      type: String,
      unique: true,
      sparse: true,
    },
    telegramUsername: String,
    telegramLinkedAt: Date,
    /** E.164 mobile number for phone (OTP) sign-in. */
    phone: {
      type: String,
      unique: true,
      sparse: true,
    },
    isPhoneVerified: {
      type: Boolean,
      default: false,
    },
    /** HMAC-SHA256 of install ids this account used (never the raw id). */
    deviceHashes: {
      type: [String],
      default: undefined,
      index: true,
    },
    /** Signals for admin review (shared device etc.). Nothing is deleted automatically. */
    abuseFlags: {
      type: [{ reason: String, relatedUserIds: [String], at: Date, _id: false }],
      default: undefined,
    },
    abuseReviewStatus: {
      type: String,
      enum: ['pending', 'cleared', 'confirmed'],
    },
    /** When the user ticked "I have read and agree to the Privacy Policy and Terms". */
    termsAcceptedAt: Date,
    /** Which Terms/Privacy text they agreed to (see src/legal/terms.ts). */
    acceptedTermsVersion: String,
    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.USER,
    },
    preferences: {
      language: {
        type: String,
        enum: ['en', 'fa'],
        default: 'en',
      },
      theme: {
        type: String,
        enum: ['light', 'dark'],
        default: 'light',
      },
      defaultProvider: String,
      notificationsEnabled: {
        type: Boolean,
        default: true,
      },
    },
    quotas: {
      monthlyGenerations: {
        type: Number,
        default: 1000,
      },
      monthlyUsed: {
        type: Number,
        default: 0,
      },
      storageGB: {
        type: Number,
        default: 100,
      },
      storageUsed: {
        type: Number,
        default: 0,
      },
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    lastLoginAt: Date,
  },
  {
    timestamps: true,
  },
);

// Indexes for performance are declared on the fields above via
// `unique`/`sparse`. Re-declaring them here produced duplicate-index warnings
// (and a conflicting non-sparse apiKey index) on every startup.

const User = model<UserDocument>('User', userSchema);

export default User;
export type { UserDocument };
