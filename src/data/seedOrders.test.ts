import { describe, expect, it } from 'vitest';
import { createSeedOrders, scopeSeedOrders } from './seedOrders';

const FIXED_NOW = new Date(2026, 10, 30);

describe('scopeSeedOrders — per-session seed ids for Supabase', () => {
  it('keeps every order\'s data intact and only rewrites the id', () => {
    const seeds = createSeedOrders(FIXED_NOW);
    const scoped = scopeSeedOrders(seeds, 'sess-abc123-xyz789');
    expect(scoped).toHaveLength(seeds.length);
    scoped.forEach((order, i) => {
      expect(order.id).toBe(`${seeds[i].id}-sess-abc123-xyz789`);
      expect(order.customerName).toBe(seeds[i].customerName);
      expect(order.deliveryDate).toBe(seeds[i].deliveryDate);
      expect(order.totalAmount).toBe(seeds[i].totalAmount);
    });
  });

  it('produces no id overlap between two different sessions (the 409 bug)', () => {
    const seeds = createSeedOrders(FIXED_NOW);
    const sessionA = scopeSeedOrders(seeds, 'sess-first-session');
    const sessionB = scopeSeedOrders(seeds, 'sess-second-session');
    const idsA = new Set(sessionA.map((o) => o.id));
    const collisions = sessionB.filter((o) => idsA.has(o.id));
    expect(collisions).toHaveLength(0);
  });

  it('scoped ids never collide with the legacy static seed ids', () => {
    const seeds = createSeedOrders(FIXED_NOW);
    const staticIds = new Set(seeds.map((o) => o.id));
    const scoped = scopeSeedOrders(seeds, 'sess-abc123-xyz789');
    expect(scoped.some((o) => staticIds.has(o.id))).toBe(false);
  });

  it('is idempotent within one session (reset re-inserts safely)', () => {
    const seeds = createSeedOrders(FIXED_NOW);
    const once = scopeSeedOrders(seeds, 'sess-same-session');
    const twice = scopeSeedOrders(seeds, 'sess-same-session');
    expect(once.map((o) => o.id)).toEqual(twice.map((o) => o.id));
  });

  it('sanitises characters that would break the id', () => {
    const seeds = createSeedOrders(FIXED_NOW);
    const scoped = scopeSeedOrders(seeds, 'sess-weird/../id');
    expect(scoped[0].id).toBe('ord-seed-1-sess-weirdid');
  });
});
