import { MemoryCreditStore } from './MemoryCreditStore';
import { MongoCreditStore } from './MongoCreditStore';
import type { CreditStore } from './types';

let current: CreditStore | null = null;

/**
 * The process-wide credit store: MongoDB normally; in-memory under
 * NODE_ENV=test or when CREDITS_STORE=memory (local API-only experiments;
 * balances vanish on restart, never use it in production).
 */
export function getCreditStore(): CreditStore {
  if (!current) {
    const wantMemory = process.env.NODE_ENV === 'test' || process.env.CREDITS_STORE === 'memory';
    current = wantMemory && process.env.NODE_ENV !== 'production' ? new MemoryCreditStore() : new MongoCreditStore();
  }
  return current;
}

/** Swap the store (tests). Pass null to reset to the default on next use. */
export function setCreditStore(store: CreditStore | null): void {
  current = store;
}

export * from './types';
export { MemoryCreditStore, MongoCreditStore };
