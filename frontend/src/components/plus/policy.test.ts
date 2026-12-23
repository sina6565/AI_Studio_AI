import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import fa from '../../i18n/locales/fa.json';
import { AD_GATED_JOB_TYPES, FREE_FEATURE_CREDITS, PLUS_ONLY_FEATURES, PLUS_WORLDS } from './policy';
import { STATIC_PLAN_INFO, staticPricing } from './staticPricing';

const backend = (p: string) => readFileSync(resolve(__dirname, '../../../../backend/src/monetization', p), 'utf8');

describe('monetization policy (web copy of the server policy)', () => {
  it('lists exactly the same Plus-only features as the server', () => {
    const m = backend('policy.ts').match(/export const PLUS_ONLY_FEATURES = \[([^\]]*)\]/);
    expect(m).toBeTruthy();
    const server = [...m![1].matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]);
    expect([...PLUS_ONLY_FEATURES]).toEqual(server);
    expect([...PLUS_ONLY_FEATURES]).toEqual(['website_build', 'game_build', 'character_3d']);
    expect(Object.values(PLUS_WORLDS).sort()).toEqual([...PLUS_ONLY_FEATURES].sort());
  });

  it('ad-gates the same job types as the server', () => {
    const m = backend('policy.ts').match(/export const AD_GATED_JOB_TYPES[^=]*= \[([^\]]*)\]/);
    const server = [...m![1].matchAll(/JobType\.([A-Z_0-9]+)/g)].map((x) => x[1].toLowerCase());
    expect([...AD_GATED_JOB_TYPES]).toEqual(server);
  });

  it('shows the server default credit price of every free feature', () => {
    const src = backend('config.ts');
    for (const [jobType, credits] of Object.entries(FREE_FEATURE_CREDITS)) {
      const m = src.match(new RegExp(`\\[JobType\\.${jobType.toUpperCase()}\\]: (\\d+)`));
      expect([jobType, m && Number(m[1])]).toEqual([jobType, credits]);
    }
  });

  it('bundled (browse-only) pricing lists exactly the Plus-only features', () => {
    expect(staticPricing('en').plusOnly).toEqual([...PLUS_ONLY_FEATURES]);
    expect(STATIC_PLAN_INFO.plans.find((p) => p.id === 'plus')!.features).toEqual(expect.arrayContaining([...PLUS_ONLY_FEATURES]));
  });

  it('has the gating copy in English and Persian', () => {
    const pick = (o: any, path: string) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
    const keys = [
      'monetization.adGate.title', 'monetization.adGate.lead', 'monetization.adGate.watch', 'monetization.adGate.watching',
      'monetization.adGate.ready', 'monetization.adGate.skipped', 'monetization.adGate.noAd', 'monetization.adGate.exempt',
      'monetization.adGate.errors.AD_REQUIRED', 'monetization.adGate.errors.AD_GATE_USED', 'monetization.adGate.errors.AD_GATE_EXPIRED',
      'monetization.adGate.errors.AD_GATE_INVALID', 'monetization.adGate.errors.AD_GATE_NOT_VERIFIED',
      'monetization.cost.credits', 'monetization.cost.earn', 'monetization.cost.free',
      'monetization.plus.rows.game', 'monetization.plus.rows.video', 'monetization.plus.rows.music', 'monetization.plus.rows.threeD', 'monetization.plus.rows.apk',
      'plusLock.features.character_3d.title', 'plusLock.features.character_3d.body',
    ];
    for (const k of keys) {
      expect([k, typeof pick(en, k)]).toEqual([k, 'string']);
      expect([k, typeof pick(fa, k)]).toEqual([k, 'string']);
    }
    // Persian strings are Persian (no English copy pasted in).
    expect(pick(fa, 'monetization.adGate.watch')).toMatch(/[\u0600-\u06FF]/);
    expect(pick(fa, 'monetization.cost.earn')).toMatch(/[\u0600-\u06FF]/);
  });
});
