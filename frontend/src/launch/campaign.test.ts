import { describe, expect, it } from 'vitest';
import { CAMPAIGN, CAMPAIGN_DAYS, campaignDay, campaignStart, countdown, DEFAULT_LAUNCH_DATE, LAUNCH_DATE } from './campaign';

const at = (iso: string) => new Date(iso);

describe('launch campaign dates', () => {
  it('defaults to launch on 2027-01-03 10:00 Tehran, 14 days after the merge date', () => {
    expect(LAUNCH_DATE.toISOString()).toBe(new Date(DEFAULT_LAUNCH_DATE).toISOString());
    expect(campaignStart().toISOString()).toBe(at('2026-12-21T00:00:00+03:30').toISOString());
  });

  it('counts campaign days on the Tehran calendar, day 14 = launch day', () => {
    expect(campaignDay(at('2026-12-20T23:59:00+03:30'))).toBe(0);
    expect(campaignDay(at('2026-12-21T00:00:00+03:30'))).toBe(1);
    expect(campaignDay(at('2026-12-21T23:59:00+03:30'))).toBe(1);
    expect(campaignDay(at('2026-12-23T12:00:00+03:30'))).toBe(3);
    expect(campaignDay(at('2027-01-03T09:00:00+03:30'))).toBe(14);
    expect(campaignDay(at('2027-02-01T00:00:00+03:30'))).toBe(14);
  });

  it('follows a different launch date', () => {
    const launch = at('2027-02-10T18:00:00+03:30');
    expect(campaignStart(launch).toISOString()).toBe(at('2027-01-28T00:00:00+03:30').toISOString());
    expect(campaignDay(at('2027-02-10T01:00:00+03:30'), launch)).toBe(14);
  });

  it('counts down to zero', () => {
    expect(countdown(at('2027-01-02T09:00:00+03:30'))).toEqual({ days: 1, hours: 1, minutes: 0, seconds: 0, done: false });
    expect(countdown(at('2027-01-04T00:00:00+03:30')).done).toBe(true);
  });

  it('has 14 days: demo film first, launch day last, every visual a /brand asset', () => {
    expect(CAMPAIGN).toHaveLength(CAMPAIGN_DAYS);
    expect(CAMPAIGN.map((d) => d.day)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(CAMPAIGN[0].key).toBe('film');
    expect(CAMPAIGN[13].key).toBe('launch');
    for (const d of CAMPAIGN) expect(d.visual).toMatch(/^\/brand\/.+\.webp$/);
  });
});
