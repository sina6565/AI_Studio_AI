/**
 * Credits, rewarded ads and plans API (backend /api/v1/credits, /api/v1/plans).
 * Uses the session token kept by the main API client.
 */
import axios, { AxiosError } from 'axios';
import apiClient from './api';
import { installGuestGuard } from '../explore/guest';
import { CAMPAIGN_MODE } from '../launch/campaign';
import { STATIC_PLAN_INFO, staticPricing } from '../components/plus/staticPricing';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const http = axios.create({ baseURL: API_URL, headers: { 'Content-Type': 'application/json' } });
http.interceptors.request.use((request) => {
  const token = apiClient.getToken();
  if (token) request.headers.Authorization = `Bearer ${token}`;
  return request;
});
installGuestGuard(http, () => apiClient.getToken());

export interface CreditBalance {
  balance: number;
  lifetimeEarned: number;
  lifetimeSpent: number;
  dailyGrant: { amount: number; cap: number; grantedToday: number };
  ads: { todayCount: number; dailyCap: number; rewardCredits: number };
  enforcement: boolean;
}

export interface CreditTx {
  id: string;
  type: 'daily_grant' | 'ad_reward' | 'spend' | 'refund' | 'admin_adjust' | 'signup_bonus';
  amount: number;
  balanceAfter: number;
  jobType?: string;
  provider?: string;
  createdAt: string;
}

export interface AdProviderInfo {
  id: string;
  region: 'international' | 'iran' | 'dev';
  platforms: Array<'web' | 'android' | 'ios'>;
  verification: 'server' | 'client' | 'mock' | 'none';
  enabled: boolean;
  clientConfig?: Record<string, unknown>;
}

export interface MonetizationPolicy {
  plusOnly: string[];
  adGated: Array<{ jobType: string; placement: string }>;
  flags: { plusGatingEnabled: boolean; adGateEnabled: boolean; adGateExemptPlus: boolean; creditsEnforced: boolean };
  costs: Record<string, number>;
}

export interface AdStart {
  sessionId: string;
  nonce: string;
  provider: string;
  expiresAt: string;
  minWatchSeconds: number;
  reward: number;
  customData: string;
  clientConfig?: Record<string, unknown>;
}

/** Plus-locked builders (asset_3d kept for old passes; 3D models are free since 2026-12-23). */
export type PlusFeature = 'website_build' | 'game_build' | 'character_3d' | 'asset_3d';

export interface PlanInfo {
  plans: Array<{ id: 'free' | 'plus'; features: string[]; purchasable: boolean }>;
  gatingEnabled: boolean;
  purchasesAvailable: boolean;
  featurePass?: { enabled: boolean; costCredits: number; hours: number };
  gateways?: Array<{ id: string; region: string; configured: boolean; implemented: boolean }>;
}

export interface FeaturePass {
  feature: PlusFeature;
  expiresAt: string;
}

export type PlusPlanId = 'plus_monthly' | 'plus_quarterly' | 'plus_yearly';
export type QuotaMetric =
  | 'websites' | 'games' | 'website_exports' | 'game_exports' | 'apk_exports' | 'characters_3d'
  | 'images' | 'music' | 'tts_minutes' | 'assets_3d' | 'storyboards';

export interface PlanPrice {
  currency: 'USD' | 'IRT';
  /** Minor units: USD cents or toman. */
  amount: number;
  original: number;
  discounted: boolean;
}

export interface PricingInfo {
  currency: 'USD' | 'IRT';
  /** Region the prices are shown for (Iran = toman/Zarinpal, International = USD/card). */
  region?: 'iran' | 'international';
  /** Free plan: daily credits up to a balance cap. */
  free?: { dailyCredits: number; balanceCap: number };
  promo: { active: boolean; percent: number; start: string; end: string; label: { fa: string; en: string } };
  plans: Array<{ id: PlusPlanId; months: number; price: PlanPrice; prices: { USD: PlanPrice; IRT: PlanPrice }; quotas: Record<QuotaMetric, number> }>;
  plusOnly: string[];
  proposedMetrics: QuotaMetric[];
  videoRender: 'needs_gpu';
  gatingEnabled?: boolean;
}

export interface MyPlan {
  plan: 'free' | 'plus';
  planId?: PlusPlanId | null;
  currentPeriodEnd?: string | null;
  entitlements: Record<string, boolean>;
  passes?: FeaturePass[];
  gatingEnabled: boolean;
}

/** Backend error code of a failed call (e.g. AD_DAILY_CAP), if any. */
export function errorCode(error: unknown): string | undefined {
  return (error as AxiosError<{ error?: { code?: string } }>)?.response?.data?.error?.code;
}

export function errorDetails(error: unknown): Record<string, unknown> | undefined {
  return (error as AxiosError<{ error?: { details?: Record<string, unknown> } }>)?.response?.data?.error?.details;
}

/** Other parts of the UI (header badge) listen for this to refresh. */
export const CREDITS_CHANGED_EVENT = 'sina:credits-changed';
export function notifyCreditsChanged(balance?: number): void {
  window.dispatchEvent(new CustomEvent(CREDITS_CHANGED_EVENT, { detail: { balance } }));
}

/** Telegram channel discount (backend /api/v1/telegram, docs/TELEGRAM_DISCOUNT.md). */
export interface TelegramConfig { enabled: boolean; discountPercent: number; channelUrl: string }
export interface TelegramStatus extends TelegramConfig {
  linked: boolean;
  member: boolean;
  eligible: boolean;
  telegramUsername?: string;
  error?: string;
}

export const telegramApi = {
  async config(): Promise<TelegramConfig> {
    if (CAMPAIGN_MODE) return { enabled: false, discountPercent: 0, channelUrl: '' };
    return (await http.get('/v1/telegram/config')).data.data;
  },
  async status(): Promise<TelegramStatus> {
    return (await http.get('/v1/telegram/status')).data.data;
  },
  /** One-time deep link to the bot (https://t.me/<bot>?start=<code>). */
  async link(): Promise<{ deepLink: string; expiresInSeconds: number }> {
    return (await http.post('/v1/telegram/link')).data.data;
  },
};

export const creditsApi = {
  async balance(): Promise<CreditBalance> {
    return (await http.get('/v1/credits/balance')).data.data;
  },
  async history(limit = 30): Promise<CreditTx[]> {
    return (await http.get('/v1/credits/history', { params: { limit } })).data.data;
  },
  async providers(): Promise<{ providers: AdProviderInfo[]; rewardCredits: number; dailyCap: number; minWatchSeconds: number }> {
    return (await http.get('/v1/credits/ads/providers')).data.data;
  },
  /** Who may run what (Plus-only, free with credits, ad-gated) and which switches are on. */
  async policy(): Promise<MonetizationPolicy> {
    return (await http.get('/v1/credits/policy')).data.data;
  },
  async startAd(provider: string, placement = 'earn_credits'): Promise<AdStart> {
    return (await http.post('/v1/credits/ads/start', { provider, placement })).data.data;
  },
  /** `adGateToken` is set for a mandatory (gate) ad: send it with the job it unlocks. */
  async completeAd(sessionId: string, nonce: string, payload: Record<string, unknown>): Promise<{ credited: number; balance: number; adGateToken?: string }> {
    return (await http.post('/v1/credits/ads/complete', { sessionId, nonce, payload })).data.data;
  },
  async plans(): Promise<PlanInfo> {
    // Browse-only campaign site: no backend, so the plans come bundled.
    if (CAMPAIGN_MODE) return STATIC_PLAN_INFO;
    return (await http.get('/v1/plans')).data.data;
  },
  async myPlan(): Promise<MyPlan> {
    return (await http.get('/v1/plans/me')).data.data;
  },
  /** Spend credits for temporary access to one Plus builder. */
  async buyPass(feature: PlusFeature): Promise<{ pass: FeaturePass; charged: number; balance: number }> {
    return (await http.post('/v1/plans/pass', { feature })).data.data;
  },
  /** Plus plans, priced on the server (promo applied). `region` from the switch; else toman for `fa`, USD otherwise. */
  async pricing(locale: string, region?: 'iran' | 'international'): Promise<PricingInfo> {
    if (CAMPAIGN_MODE) return staticPricing(locale, new Date(), region ? (region === 'iran' ? 'IRT' : 'USD') : null);
    return (await http.get('/v1/plans/pricing', { params: region ? { locale, region } : { locale } })).data.data;
  },
  /** Start a Plus checkout for one plan; the browser goes to the gateway's redirectUrl. */
  async checkout(gateway: 'zarinpal' | 'stripe' | 'mock', planId: PlusPlanId = 'plus_monthly'): Promise<{ gateway: string; redirectUrl: string; reference: string }> {
    return (await http.post('/v1/plans/checkout', { gateway, planId })).data.data;
  },
};
