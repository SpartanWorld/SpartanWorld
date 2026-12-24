import { describe, expect, it } from 'vitest';
import { createInitialData } from './store';
import { esvMonthly, fopIncomeByMonth, fopIncomeItems, groupLimit, monthTax, planTaxes, taxKind, taxPaid, yearTax } from './tax';
import type { FinanceData } from './types';

function data(): FinanceData {
  const d = createInitialData();
  d.accounts = [
    { id: 'fop', name: 'Mono ФОП', currency: 'UAH', initialBalance: 0 },
    { id: 'card', name: 'Чорна', currency: 'UAH', initialBalance: 0 },
  ];
  d.transactions = [
    { id: '1', type: 'income', accountId: 'fop', amount: 8_101_850, date: '2026-05-10' },
    { id: '2', type: 'income', accountId: 'card', amount: 500_000, date: '2026-05-11' },
    { id: '3', type: 'transfer', accountId: 'card', toAccountId: 'fop', amount: 100_000, date: '2026-05-12' },
    { id: '4', type: 'expense', accountId: 'card', amount: 405_092, date: '2026-05-20', note: 'Сплата ЄП через Дію' },
    { id: '5', type: 'expense', accountId: 'card', amount: 190_234, date: '2026-05-20', note: 'ЄСВ' },
    { id: '6', type: 'expense', accountId: 'card', amount: 2_000, date: '2026-05-20', note: 'Комісія Дія' },
    { id: '7', type: 'expense', accountId: 'card', amount: 30_000, date: '2026-05-21', note: 'Сільпо' },
  ];
  return d;
}

describe('податки ФОП', () => {
  it('рахує ЄП 5 %, ВЗ 1 % і мінімальний ЄСВ для 3 групи', () => {
    const t = monthTax({ group: 3, rate3: 0.05 }, '2026-05', 8_101_850);
    expect(t.ep).toBe(405_093);
    expect(t.vz).toBe(81_019);
    expect(t.esv).toBe(190_234);
    expect(esvMonthly(2027)).toBe(210_012);
  });

  it('фіксовані ЄП і ВЗ для 1 і 2 групи', () => {
    expect(monthTax({ group: 2, rate3: 0.05 }, '2026-01', 0)).toMatchObject({ ep: 172_940, vz: 86_470 });
    expect(monthTax({ group: 1, rate3: 0.05 }, '2026-01', 0)).toMatchObject({ ep: 33_280 });
  });

  it('ліміти груп', () => {
    expect(groupLimit(3, 2026)).toBe(1_009_104_900);
    expect(groupLimit(1, 2027)).toBe(159_418_200);
  });

  it('доходи — лише на рахунках ФОП; квартали і строки', () => {
    const q = yearTax(data(), { group: 3, rate3: 0.05 }, 2026);
    expect(q[1].income).toBe(8_101_850);
    expect(q[1].payBy).toBe('2026-08-19');
    expect(q[1].esvBy).toBe('2026-07-20');
    expect(q[1].declareBy).toBe('2026-08-09');
  });

  it('сплати: розпізнає ЄП, ЄСВ і комісію, ігнорує звичайні покупки', () => {
    const p = taxPaid(data(), '2026-05-01', '2026-05-31');
    expect(p).toMatchObject({ ep: 405_092, esv: 190_234, other: 2_000, total: 597_326 });
    expect(taxKind('Військовий збір')).toBe('vz');
    expect(taxKind('Оплата ВЗ за травень')).toBe('vz');
    expect(taxKind('Ресторан Везувій')).toBe('other');
  });

  it('план на майбутній місяць — за останнім доходом', () => {
    expect(planTaxes(data(), { group: 3, rate3: 0.05 }, '2026-06').ep).toBe(405_093);
  });
});

describe('з чого складається дохід ФОП', () => {
  it('оплачені надходження замінюють банк за свій місяць; сума пунктів = дохід місяця', () => {
    const d = data();
    d.transactions.push({ id: '8', type: 'income', accountId: 'fop', amount: 900_000, date: '2026-06-02', note: 'Банк' });
    d.inflows = [
      { id: 'a', month: '2026-06', client: 'А', date: '2026-06-05', amount: 700_000, transit: 500_000, currency: 'UAH', fact: 700_000, paid: true, source: 'ФОП' },
      { id: 'b', month: '2026-06', client: 'Б', date: '2026-06-06', amount: 300_000, currency: 'UAH', fact: 300_000, source: 'ФОП' },
    ];
    const s = { group: 3, rate3: 0.05 } as const;
    expect(fopIncomeItems(d, s).map((x) => [x.id, x.month, x.source])).toEqual([['1', '2026-05', 'transaction'], ['a', '2026-06', 'inflow']]);
    expect(fopIncomeByMonth(d, s).get('2026-06')).toBe(700_000);
  });
});
