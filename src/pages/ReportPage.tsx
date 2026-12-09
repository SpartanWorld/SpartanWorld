import { Check, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PageProps } from '../App';
import { ClientsCard } from '../components/ClientsCard';
import { TagsCard } from '../components/TagsCard';
import { Donut } from '../components/Donut';
import { MonthPicker } from '../components/MonthPicker';
import { TrendChart } from '../components/TrendChart';
import { Empty, PageHeader, SummaryTiles } from '../components/ui';
import { useFinance } from '../lib/context';
import {
  todayISO,
  expandSplits,
  expensesByCategory,
  expenseStructure,
  formatMoney,
  formatMonth,
  monthEnd,
  monthlyTrend,
  monthsOf,
  monthSummary,
  shiftMonth,
  type Period,
} from '../lib/finance';
import { CategoryIcon } from '../lib/icons';
import { compareWithPrevious } from '../lib/notifications';

/** «Порівняно з листопадом» */
const MONTH_INSTRUMENTAL = ['січнем', 'лютим', 'березнем', 'квітнем', 'травнем', 'червнем', 'липнем', 'серпнем', 'вереснем', 'жовтнем', 'листопадом', 'груднем'];

type Preset = 'month' | '3' | '6' | '12' | 'year' | 'custom';
const PRESETS: Array<[Preset, string]> = [
  ['month', 'Місяць'],
  ['3', '3 міс'],
  ['6', '6 міс'],
  ['12', '12 міс'],
  ['year', 'Рік'],
  ['custom', 'Свій'],
];
const NONE = '__none';

function shortMonthYear(m: string) {
  const [name, year] = formatMonth(m).split(' ');
  return `${name.slice(0, 3).toLowerCase()} ${year}`;
}

export function ReportPage({ month, onMonthChange }: PageProps) {
  const { data } = useFinance();
  const [preset, setPreset] = useState<Preset>('month');
  const [from, setFrom] = useState(() => `${shiftMonth(month, -2)}-01`);
  const [to, setTo] = useState(() => todayISO());
  const [cats, setCats] = useState<Set<string>>(new Set());
  const [showCats, setShowCats] = useState(false);

  const period: Period =
    preset === 'month'
      ? month
      : preset === 'year'
        ? { from: `${month.slice(0, 4)}-01-01`, to: `${month.slice(0, 4)}-12-31` }
        : preset === 'custom'
          ? { from: from <= to ? from : to, to: from <= to ? to : from }
          : { from: `${shiftMonth(month, 1 - Number(preset))}-01`, to: monthEnd(month) };

  // Вибрані категорії: порожній набір означає «усі».
  const scoped = useMemo(
    () =>
      cats.size === 0
        ? data
        : { ...data, transactions: expandSplits(data.transactions).filter((t) => cats.has(t.categoryId ?? NONE)) },
    [data, cats],
  );

  const summaries = monthSummary(scoped, period);
  const uah = summaries.find((s) => s.currency === 'UAH') ?? { currency: 'UAH' as const, income: 0, expense: 0, net: 0 };
  const others = summaries.filter((s) => s.currency !== 'UAH');
  const structure = expenseStructure(scoped, period, 3);
  const all = expensesByCategory(scoped, period);
  const months = monthsOf(period);
  const trend = typeof period === 'string' ? monthlyTrend(scoped, month, 6) : monthlyTrend(scoped, months.slice(-24));
  const cmp = compareWithPrevious(scoped, month, todayISO());
  const totalDiff = cmp.current - cmp.previous;
  const prevName = MONTH_INSTRUMENTAL[Number(cmp.prevMonth.slice(5, 7)) - 1];
  const rangeLabel =
    typeof period === 'string'
      ? ''
      : months.length > 1
        ? `${shortMonthYear(months[0])} – ${shortMonthYear(months[months.length - 1])}`
        : shortMonthYear(months[0]);

  const toggleCat = (id: string) => {
    const next = new Set(cats);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCats(next);
  };
  const catGroups: Array<[string, Array<{ id: string; name: string; color: string }>]> = [
    ['Витрати', data.categories.filter((c) => c.kind === 'expense')],
    ['Доходи', data.categories.filter((c) => c.kind === 'income')],
  ];

  return (
    <div className="stack">
      <PageHeader title="Звіт">
        {preset !== 'custom' && <MonthPicker month={month} onChange={onMonthChange} />}
      </PageHeader>

      <section className="card panel report-filters">
        <div className="preset-row" role="tablist" aria-label="Період">
          {PRESETS.map(([v, label]) => (
            <button key={v} role="tab" aria-selected={preset === v} className={`chip${preset === v ? ' on' : ''}`} onClick={() => setPreset(v)}>
              {label}
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <div className="date-range">
            <label>
              <span className="muted small">Від</span>
              <input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </label>
            <label>
              <span className="muted small">До</span>
              <input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
            </label>
          </div>
        )}
        {rangeLabel && <p className="muted small range-label">Період: {rangeLabel}</p>}
        <button className="list-row" onClick={() => setShowCats(!showCats)} aria-expanded={showCats}>
          <span className="row-icon">
            <SlidersHorizontal aria-hidden />
          </span>
          <span className="grow">Категорії</span>
          <span className="muted small">{cats.size === 0 ? 'усі' : `вибрано ${cats.size}`}</span>
        </button>
        {showCats && (
          <div className="cat-filter">
            {catGroups.map(([title, list]) => (
              <div key={title}>
                <p className="muted small cat-filter-title">{title}</p>
                <div className="chip-wrap">
                  {list.map((c) => (
                    <button key={c.id} className={`chip${cats.has(c.id) ? ' on' : ''}`} onClick={() => toggleCat(c.id)}>
                      <i className="dot" style={{ background: c.color }} />
                      {c.name}
                      {cats.has(c.id) && <Check aria-hidden size={14} />}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="chip-wrap">
              <button className={`chip${cats.has(NONE) ? ' on' : ''}`} onClick={() => toggleCat(NONE)}>
                Без категорії
              </button>
              {cats.size > 0 && (
                <button className="btn text" onClick={() => setCats(new Set())}>
                  Скинути
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <SummaryTiles summary={uah} />
      {others.map((s) => (
        <SummaryTiles key={s.currency} summary={s} />
      ))}

      <section className="card">
        {structure.length ? (
          <Donut slices={structure} total={uah.expense} />
        ) : (
          <Empty>Витрат у гривні за цей період немає.</Empty>
        )}
      </section>

      {preset === 'month' && cmp.previous > 0 && cmp.current > 0 && (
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

      <ClientsCard period={period} />
      <TagsCard period={period} />

      <section className="card">
        <h2>{typeof period === 'string' ? 'Динаміка за 6 місяців' : 'Динаміка по місяцях'}</h2>
        <TrendChart points={trend} />
      </section>
    </div>
  );
}
