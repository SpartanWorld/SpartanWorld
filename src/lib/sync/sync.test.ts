import { describe, expect, it } from 'vitest';
import { createInitialData, reducer } from '../store';
import type { FinanceData, Transaction } from '../types';
import { syncOnce, type RemoteStore, type SyncMeta } from './engine';
import { mergeData } from './merge';

const tx = (id: string, amount = 100): Transaction => ({ id, type: 'expense', accountId: 'card', amount, date: '2026-12-01' });

class FakeCloud implements RemoteStore {
  doc: { data: FinanceData; rev: string } | null = null;
  saves = 0;
  async load() {
    return this.doc ? { data: structuredClone(this.doc.data), rev: this.doc.rev } : null;
  }
  async save(data: FinanceData, rev: string) {
    this.saves++;
    this.doc = { data: structuredClone(data), rev };
  }
}

/** Імітація пристрою: локальні дані + метадані синхронізації. */
class Device {
  data: FinanceData;
  meta: SyncMeta = { dirty: false };
  constructor(
    public cloud: FakeCloud,
    data = createInitialData(),
  ) {
    this.data = data;
  }
  do(action: Parameters<typeof reducer>[1]) {
    this.data = reducer(this.data, action);
    this.meta = { ...this.meta, dirty: true };
  }
  sync() {
    let n = 0;
    return syncOnce({
      remote: this.cloud,
      getLocal: () => this.data,
      applyLocal: (d) => (this.data = d),
      meta: { get: () => this.meta, set: (m) => (this.meta = m) },
      makeRev: () => `rev${Date.now()}-${++n}-${Math.random()}`,
    });
  }
  ids() {
    return this.data.transactions.map((t) => t.id).sort();
  }
}

describe('mergeData', () => {
  it('unions records, keeps deletions and prefers the first side on conflicts', () => {
    const a = createInitialData();
    const b = createInitialData();
    a.transactions = [tx('1', 100), tx('2', 200)];
    b.transactions = [tx('1', 999), tx('3', 300)];
    b.deleted = ['2'];
    const m = mergeData(a, b);
    expect(m.transactions.map((t) => [t.id, t.amount])).toEqual([
      ['1', 100],
      ['3', 300],
    ]);
    expect(m.deleted).toEqual(['2']);
  });

  it('keeps the latest lastApplied for recurring items and the newest rates', () => {
    const a = createInitialData();
    const b = createInitialData();
    const r = { id: 'r', type: 'expense' as const, accountId: 'card', amount: 1, note: 'x', day: 1, startMonth: '2026-10' };
    a.recurring = [{ ...r, lastApplied: '2026-10' }];
    b.recurring = [{ ...r, lastApplied: '2026-12' }];
    a.rates = { USD: 41, EUR: 48, date: '2026-12-01', source: 'nbu' };
    b.rates = { USD: 42, EUR: 49, date: '2026-12-09', source: 'nbu' };
    const m = mergeData(a, b);
    expect(m.recurring?.[0].lastApplied).toBe('2026-12');
    expect(m.rates?.USD).toBe(42);
  });
});

describe('syncOnce between two devices', () => {
  it('uploads the first device and downloads on an empty second device', async () => {
    const cloud = new FakeCloud();
    const laptop = new Device(cloud);
    laptop.do({ type: 'transaction/upsert', transaction: tx('a') });
    expect(await laptop.sync()).toBe('pushed');

    const phone = new Device(cloud);
    expect(await phone.sync()).toBe('pulled');
    expect(phone.ids()).toEqual(['a']);
    expect(await phone.sync()).toBe('unchanged');
  });

  it('merges changes made on both devices without losing any', async () => {
    const cloud = new FakeCloud();
    const laptop = new Device(cloud);
    const phone = new Device(cloud);
    laptop.do({ type: 'transaction/upsert', transaction: tx('a') });
    await laptop.sync();
    await phone.sync();

    // Обидва пристрої працюють офлайн
    laptop.do({ type: 'transaction/upsert', transaction: tx('from-laptop') });
    laptop.do({ type: 'transaction/delete', id: 'a' });
    phone.do({ type: 'transaction/upsert', transaction: tx('from-phone') });

    expect(await phone.sync()).toBe('pushed');
    expect(await laptop.sync()).toBe('merged');
    expect(await phone.sync()).toBe('pulled');

    expect(laptop.ids()).toEqual(['from-laptop', 'from-phone']);
    expect(phone.ids()).toEqual(['from-laptop', 'from-phone']);
  });

  it('merges local data on first sign-in instead of overwriting it', async () => {
    const cloud = new FakeCloud();
    const laptop = new Device(cloud);
    laptop.do({ type: 'transaction/upsert', transaction: tx('cloud') });
    await laptop.sync();

    const old = createInitialData();
    old.transactions = [tx('offline-before-login')];
    const phone = new Device(cloud, old); // meta.dirty=false, але дані є
    expect(await phone.sync()).toBe('merged');
    expect(phone.ids()).toEqual(['cloud', 'offline-before-login']);
  });

  it('does not push when nothing changed', async () => {
    const cloud = new FakeCloud();
    const d = new Device(cloud);
    await d.sync();
    const saves = cloud.saves;
    await d.sync();
    await d.sync();
    expect(cloud.saves).toBe(saves);
  });
});

describe('codec', () => {
  it('round-trips data through gzip', async () => {
    const { encode, decode } = await import('./codec');
    const d = createInitialData();
    d.transactions = Array.from({ length: 2000 }, (_, i) => ({ ...tx(`t${i}`, i), note: 'Сільпо, продукти на тиждень' }));
    const bytes = await encode(d);
    expect(bytes[0]).toBe(0x1f);
    expect(bytes.length).toBeLessThan(JSON.stringify(d).length / 4);
    expect(await decode(bytes)).toEqual(d);
  });
});

describe('budgets in sync', () => {
  it('unions budgets and respects budget deletions', () => {
    let a = createInitialData();
    let b = createInitialData();
    a = reducer(a, { type: 'budget/set', budget: { categoryId: 'cat-1', limit: 100 } });
    b = reducer(b, { type: 'budget/set', budget: { categoryId: 'cat-1', limit: 999 } });
    b = reducer(b, { type: 'budget/set', budget: { categoryId: 'cat-2', limit: 200 } });
    expect(mergeData(a, b).budgets).toEqual([
      { categoryId: 'cat-1', limit: 100 },
      { categoryId: 'cat-2', limit: 200 },
    ]);
    b = reducer(b, { type: 'budget/delete', categoryId: 'cat-2' });
    expect(mergeData(b, a).budgets).toEqual([{ categoryId: 'cat-1', limit: 999 }]);
    // повторне створення знімає позначку видалення
    b = reducer(b, { type: 'budget/set', budget: { categoryId: 'cat-2', limit: 5 } });
    expect(b.deleted).not.toContain('budget:cat-2');
  });
});

describe('force push after reset', () => {
  it('overwrites the cloud instead of merging', async () => {
    const cloud = new FakeCloud();
    const a = new Device(cloud);
    a.do({ type: 'transaction/upsert', transaction: tx('old') });
    await a.sync();
    a.data = createInitialData();
    a.meta = { ...a.meta, force: true, dirty: true };
    expect(await a.sync()).toBe('pushed');
    expect(cloud.doc?.data.transactions).toEqual([]);
  });
});
