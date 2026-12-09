import { describe, expect, it } from 'vitest';
import { matchesFilter, EMPTY_FILTER } from './csvExport';
import { createInitialData } from './store';
import { allTags, parseTags, tagTotals } from './tags';

describe('теги', () => {
  it('розбір введення', () => {
    expect(parseTags('#Відпустка, ремонт  #ремонт; Кіпр 2026')).toEqual(['відпустка', 'ремонт', 'кіпр 2026']);
  });

  it('суми, частота і фільтр', () => {
    const d = createInitialData();
    d.accounts = [{ id: 'a', name: 'К', currency: 'UAH', initialBalance: 0 }];
    d.transactions = [
      { id: '1', type: 'expense', accountId: 'a', amount: 500, date: '2026-12-01', tags: ['відпустка'] },
      { id: '2', type: 'expense', accountId: 'a', amount: 300, date: '2026-12-02', tags: ['відпустка', 'ремонт'] },
      { id: '3', type: 'income', accountId: 'a', amount: 100, date: '2026-12-03', tags: ['ремонт'] },
      { id: '4', type: 'expense', accountId: 'a', amount: 999, date: '2026-11-03', tags: ['ремонт'] },
    ];
    expect(allTags(d)).toEqual(['ремонт', 'відпустка']);
    expect(tagTotals(d, '2026-12')).toEqual([
      { tag: 'відпустка', expense: 800, income: 0, count: 2 },
      { tag: 'ремонт', expense: 300, income: 100, count: 2 },
    ]);
    expect(matchesFilter(d.transactions[0], { ...EMPTY_FILTER, tag: 'ремонт' })).toBe(false);
    expect(matchesFilter(d.transactions[1], { ...EMPTY_FILTER, tag: 'ремонт' })).toBe(true);
  });
});
