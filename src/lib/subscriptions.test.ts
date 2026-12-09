import { describe, expect, it } from 'vitest';
import { createInitialData } from './store';
import { findSubscriptions, subKey } from './subscriptions';
import type { Transaction } from './types';

const ex = (id: string, date: string, amount: number, note: string): Transaction => ({ id, type: 'expense', accountId: 'a', amount, date, note });

describe('пошук підписок', () => {
  it('ключ без номерів', () => {
    expect(subKey('Netflix.com 4421 · коментар')).toBe('netflix.com');
  });

  it('знаходить щомісячні й ігнорує звичайні покупки', () => {
    const d = createInitialData();
    d.accounts = [{ id: 'a', name: 'Чорна', currency: 'UAH', initialBalance: 0 }];
    d.transactions = [
      ex('n1', '2026-09-03', 39_900, 'Netflix'),
      ex('n2', '2026-10-03', 39_900, 'Netflix'),
      ex('n3', '2026-11-03', 39_900, 'Netflix'),
      ex('n4', '2026-12-03', 41_900, 'Netflix'),
      ex('s1', '2026-09-03', 12_000, 'Сільпо'),
      ex('s2', '2026-09-10', 54_000, 'Сільпо'),
      ex('s3', '2026-10-03', 31_000, 'Сільпо'),
      ex('s4', '2026-11-03', 8_000, 'Сільпо'),
      ex('o1', '2026-06-01', 10_000, 'Old Gym'),
      ex('o2', '2026-07-01', 10_000, 'Old Gym'),
      ex('o3', '2026-08-01', 10_000, 'Old Gym'),
    ];
    const subs = findSubscriptions(d, '2026-12-09');
    expect(subs.map((s) => s.name)).toEqual(['Netflix']);
    expect(subs[0]).toMatchObject({ period: 'month', count: 4, next: '2027-01-02', yearlyUAH: 39_900 * 12 });
  });
});
