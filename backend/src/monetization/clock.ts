/**
 * Injectable clock for monetization (promo windows, billing months, quotas).
 * Production uses the real time; tests call `setClock(() => fixedDate)` so no
 * test depends on today's date (a hard-coded date once broke CI when it passed).
 */

let current: () => Date = () => new Date();

export const now = (): Date => current();

export function setClock(fn: (() => Date) | null): void {
  current = fn ?? (() => new Date());
}
