import { describe, expect, it } from 'vitest';
import { clientOf, incomeByClient, rawClient } from './clients';
import { createInitialData } from './store';

describe('доходи по клієнтах', () => {
  it('назва з опису і обʼєднання', () => {
    expect(rawClient({ note: 'Від: ТОВ «Знаєш Агенсі» · за листопад' })).toBe('ТОВ Знаєш Агенсі');
    expect(rawClient({ note: 'Premier Dental · ФОП' })).toBe('Premier Dental');
    expect(clientOf({ note: 'Від: ТОВ «Знаєш Агенсі»' }, [{ id: 'a', match: 'знаєш', client: 'Znaesh Agency' }])).toBe('Znaesh Agency');
    expect(clientOf({ note: 'x', client: 'Upwork' })).toBe('Upwork');
  });

  it('сумує за період і пропускає повернення та кешбек', () => {
    const d = createInitialData();
    d.accounts = [{ id: 'a', name: 'ФОП', currency: 'UAH', initialBalance: 0 }];
    d.clients = [{ id: 'x', match: 'знаєш', client: 'Znaesh Agency' }];
    const inc = (id: string, amount: number, date: string, note: string) => ({ id, type: 'income' as const, accountId: 'a', amount, date, note });
    d.transactions = [
      inc('1', 100, '2026-11-02', 'Znaesh Agency · ФОП'),
      inc('2', 300, '2026-11-20', 'Від: ТОВ ЗНАЄШ'),
      inc('3', 200, '2026-11-05', 'Premier Dental'),
      inc('4', 50, '2026-11-06', 'Скасування. Bolt'),
      inc('5', 999, '2026-10-06', 'Premier Dental'),
    ];
    const r = incomeByClient(d, '2026-11');
    expect(r.map((c) => [c.client, c.total, c.count])).toEqual([
      ['Znaesh Agency', 400, 2],
      ['Premier Dental', 200, 1],
    ]);
    expect(r[0].last).toBe('2026-11-20');
  });
});
