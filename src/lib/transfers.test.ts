import { describe, expect, it } from 'vitest';
import { pairOwnTransfers } from './transfers';
import type { Account, Transaction } from './types';

const accounts: Account[] = [
  { id: 'uah', name: 'Чорна', currency: 'UAH', initialBalance: 0 },
  { id: 'fop', name: 'ФОП', currency: 'UAH', initialBalance: 0 },
  { id: 'usd', name: 'ФОП USD', currency: 'USD', initialBalance: 0 },
];
const rates = { USD: 41.5, EUR: 48, date: '2026-12-01', source: 'nbu' as const };
const t = (id: string, type: 'income' | 'expense', accountId: string, amount: number, date: string, note?: string): Transaction => ({
  id, type, accountId, amount, date, note, importKey: `mono:${id}`,
});
const run = (list: Transaction[]) => pairOwnTransfers(list, accounts, { eligible: () => true, rates });

describe('перекази між своїми рахунками', () => {
  it('той самий день і сума', () => {
    const r = run([t('a', 'expense', 'fop', 500_000, '2026-12-01'), t('b', 'income', 'uah', 500_000, '2026-12-01')]);
    expect(r.removed).toEqual(['b']);
    expect(r.transactions[0]).toMatchObject({ type: 'transfer', accountId: 'fop', toAccountId: 'uah', importKey: 'mono:a+b' });
  });

  it('сусідній день — лише з ознакою переказу', () => {
    const own = run([t('a', 'expense', 'fop', 500_000, '2026-12-01', 'На чорну картку'), t('b', 'income', 'uah', 500_000, '2026-12-02', 'З рахунку ФОП')]);
    expect(own.removed).toEqual(['b']);
    const strangers = run([t('a', 'expense', 'fop', 500_000, '2026-12-01', 'Оренда'), t('b', 'income', 'uah', 500_000, '2026-12-02', 'Від: Іван')]);
    expect(strangers.removed).toEqual([]);
  });

  it('обмін валют з різними сумами', () => {
    const r = run([t('a', 'expense', 'usd', 100_000, '2026-12-03', 'Продаж валюти'), t('b', 'income', 'fop', 4_100_000, '2026-12-03', 'Продаж валюти')]);
    expect(r.transactions[0]).toMatchObject({ type: 'transfer', accountId: 'usd', toAccountId: 'fop', amount: 100_000, toAmount: 4_100_000 });
  });

  it('поповнення валютної картки з гривневої без слів в описі — за курсом', () => {
    // 464,69 $ за ~19 750 ₴ (курс 42,5 при НБУ 41,5 — спред банку).
    const r = run([t('a', 'expense', 'uah', 1_974_933, '2026-12-03', 'Переказ'), t('b', 'income', 'usd', 46_469, '2026-12-03', 'Поповнення')]);
    expect(r.removed).toEqual(['b']);
    expect(r.transactions[0]).toMatchObject({ type: 'transfer', toAccountId: 'usd', toAmount: 46_469 });
    const far = run([t('a', 'expense', 'uah', 2_500_000, '2026-12-03', 'Переказ'), t('b', 'income', 'usd', 46_469, '2026-12-03', 'Поповнення')]);
    expect(far.removed).toEqual([]);
  });

  it('обмін з курсом, що сильно відрізняється, не обʼєднується', () => {
    const r = run([t('a', 'expense', 'usd', 100_000, '2026-12-03', 'Продаж валюти'), t('b', 'income', 'fop', 2_000_000, '2026-12-03', 'Продаж валюти')]);
    expect(r.removed).toEqual([]);
  });
});
