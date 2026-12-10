import { inPeriod } from './finance';
import { inflowTotals, inflowsOf } from './inflows';
import { toUAH } from './rates';
import { DEFAULT_TAX, fopIncomeByMonth, monthTax } from './tax';
import type { Cents, FinanceData } from './types';

export interface IncomeBreakdown {
  /** Надійшло за місяць (₴). */
  income: Cents;
  /** Звідки сума: ручні «Надходження» чи операції з рахунків. */
  source: 'inflows' | 'transactions';
  /** Ще очікується за планом надходжень. */
  expected: Cents;
  /** Податки ФОП за місяць: ЄП + ВЗ + ЄСВ. */
  tax: Cents;
  /** Чистими: надійшло мінус податки. */
  net: Cents;
}

/** Як у таблиці: скільки надійшло, скільки з цього на податки і скільки лишається чистими. */
/**
 * `data` — дані для аналітики (без переказів своїх і транзиту), `taxData` — повні дані:
 * податок ФОП рахується з усього, що надійшло на рахунок, включно з рекламним бюджетом клієнта.
 */
export function incomeBreakdown(data: FinanceData, month: string, taxData: FinanceData = data): IncomeBreakdown {
  const items = inflowsOf(data, month);
  const totals = inflowTotals(items, data);
  let income: Cents;
  let source: IncomeBreakdown['source'];
  if (items.length > 0) {
    income = totals.fact;
    source = 'inflows';
  } else {
    const cur = new Map(data.accounts.map((a) => [a.id, a.currency]));
    income = data.transactions
      .filter((t) => t.type === 'income' && inPeriod(t.date, month))
      .reduce((s, t) => s + (toUAH(t.amount, cur.get(t.accountId) ?? 'UAH', data.rates) ?? 0), 0);
    source = 'transactions';
  }
  const settings = data.tax ?? DEFAULT_TAX;
  const t = monthTax(settings, month, fopIncomeByMonth(taxData, settings).get(month) ?? 0);
  const tax = t.ep + t.vz + t.esv;
  return { income, source, expected: totals.pending, tax, net: income - tax };
}
