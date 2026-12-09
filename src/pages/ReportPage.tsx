import type { PageProps } from '../App';
import { Donut } from '../components/Donut';
import { MonthPicker } from '../components/MonthPicker';
import { TrendChart } from '../components/TrendChart';
import { Empty, PageHeader, SummaryTiles } from '../components/ui';
import { useFinance } from '../lib/context';
import { todayISO, expensesByCategory, expenseStructure, formatMoney, monthlyTrend, monthSummary } from '../lib/finance';
import { CategoryIcon } from '../lib/icons';
import { compareWithPrevious } from '../lib/notifications';

/** «Порівняно з листопадом» */
const MONTH_INSTRUMENTAL = ['січнем', 'лютим', 'березнем', 'квітнем', 'травнем', 'червнем', 'липнем', 'серпнем', 'вереснем', 'жовтнем', 'листопадом', 'груднем'];

export function ReportPage({ month, onMonthChange }: PageProps) {
  const { data } = useFinance();
  const summaries = monthSummary(data, month);
  const uah = summaries.find((s) => s.currency === 'UAH') ?? { currency: 'UAH' as const, income: 0, expense: 0, net: 0 };
  const others = summaries.filter((s) => s.currency !== 'UAH');
  const structure = expenseStructure(data, month, 3);
  const all = expensesByCategory(data, month);
  const trend = monthlyTrend(data, month, 6);
  const cmp = compareWithPrevious(data, month, todayISO());
  const totalDiff = cmp.current - cmp.previous;
  const prevName = MONTH_INSTRUMENTAL[Number(cmp.prevMonth.slice(5, 7)) - 1];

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

      {cmp.previous > 0 && cmp.current > 0 && (
        <section className="card">
          <h2>Порівняно з {prevName}</h2>
          {cmp.uptoDay !== null && <p className="muted small compare-note">За 1–{cmp.uptoDay} число обох місяців.</p>}
          <div className="compare-head">
            <span className={totalDiff > 0 ? 'delta up' : 'delta down'}>
              {totalDiff > 0 ? '+' : '−'}
              {Math.abs(Math.round((totalDiff / cmp.previous) * 100))} %
            </span>
            <span className="muted">
              витрат: {formatMoney(cmp.current)} проти {formatMoney(cmp.previous)}
            </span>
          </div>
          <ul className="rows">
            {cmp.changes.slice(0, 4).map((c) => (
              <li key={c.categoryId ?? 'none'}>
                <CategoryIcon category={data.categories.find((x) => x.id === c.categoryId)} size="sm" />
                <span className="grow">{c.name}</span>
                <span className="muted small">
                  {formatMoney(c.previous)} → {formatMoney(c.current)}
                </span>
                <strong className={c.diff > 0 ? 'delta up' : 'delta down'}>
                  {c.diff > 0 ? '+' : ''}
                  {formatMoney(c.diff)}
                </strong>
              </li>
            ))}
          </ul>
        </section>
      )}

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
