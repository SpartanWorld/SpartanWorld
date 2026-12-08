import type { PageProps } from '../App';
import { Donut } from '../components/Donut';
import { MonthPicker } from '../components/MonthPicker';
import { TrendChart } from '../components/TrendChart';
import { Empty, PageHeader, SummaryTiles } from '../components/ui';
import { useFinance } from '../lib/context';
import { expensesByCategory, expenseStructure, formatMoney, monthlyTrend, monthSummary } from '../lib/finance';
import { CategoryIcon } from '../lib/icons';

export function ReportPage({ month, onMonthChange }: PageProps) {
  const { data } = useFinance();
  const summaries = monthSummary(data, month);
  const uah = summaries.find((s) => s.currency === 'UAH') ?? { currency: 'UAH' as const, income: 0, expense: 0, net: 0 };
  const others = summaries.filter((s) => s.currency !== 'UAH');
  const structure = expenseStructure(data, month, 3);
  const all = expensesByCategory(data, month);
  const trend = monthlyTrend(data, month, 6);

  return (
    <div className="stack">
      <PageHeader title="Звіт за місяць">
        <MonthPicker month={month} onChange={onMonthChange} />
      </PageHeader>

      <SummaryTiles summary={uah} />
      {others.map((s) => (
        <SummaryTiles key={s.currency} summary={s} />
      ))}

      <section className="card">
        {structure.length ? (
          <Donut slices={structure} total={uah.expense} />
        ) : (
          <Empty>Витрат у гривні за цей місяць немає.</Empty>
        )}
      </section>

      {all.length > 0 && (
        <section className="card">
          <h2>Усі категорії</h2>
          <ul className="rows">
            {all.map((c) => (
              <li key={c.categoryId ?? 'none'}>
                <CategoryIcon category={c.category} size="sm" />
                <span className="grow">{c.category?.name ?? 'Без категорії'}</span>
                <span className="muted small">{Math.round((c.total / uah.expense) * 100)} %</span>
                <strong className="amount">{formatMoney(c.total)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Динаміка за 6 місяців</h2>
        <TrendChart points={trend} />
      </section>
    </div>
  );
}
