import { Check, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PageProps } from '../App';
import { TagsCard } from '../components/TagsCard';
import { TransactionForm } from '../components/TransactionForm';
import { Donut } from '../components/Donut';
import { MonthPicker } from '../components/MonthPicker';
import { TrendChart } from '../components/TrendChart';
import { Empty, PageHeader, SummaryTiles } from '../components/ui';
import { useFinance } from '../lib/context';
import {
  todayISO,
  inflowIncomeMonths,
  ownAmount,
  expandSplits,
  expensesByCategory,
  expenseStructure,
  formatMoney,
  formatMonth,
  monthEnd,
  inPeriod,
  monthlyTrendIn,
  monthsOf,
  monthSummary,
  shiftMonth,
  type Period,
} from '../lib/finance';
import { received, receivedOwn } from '../lib/inflowSplit';
import { CategoryIcon } from '../lib/icons';
import { compareWithPrevious } from '../lib/notifications';
import type { CurrencyCode } from '../lib/types';

/** «Порівняно з листопадом» */
const MONTH_INSTRUMENTAL = ['січнем', 'лютим', 'березнем', 'квітнем', 'травнем', 'червнем', 'липнем', 'серпнем', 'вереснем', 'жовтнем', 'листопадом', 'груднем'];

type Preset = 'month' | '3' | '6' | '9' | '12' | 'year' | 'custom';
const PRESETS: Array<[Preset, string]> = [
  ['month', 'Місяць'],
  ['3', '3 міс'],
  ['6', '6 міс'],
  ['9', '9 міс'],
  ['12', '12 міс'],
  ['year', 'Рік'],
  ['custom', 'Свій'],
];
const NONE = '__none';

function shortMonthYear(m: string) {
  const [name, year] = formatMonth(m).split(' ');
  return `${name.slice(0, 3).toLowerCase()} ${year}`;
}

export function ReportPage({ month, onMonthChange, initialView, onNavigate }: PageProps) {
  const { data: raw, stats: data, dispatch } = useFinance();
  const [showIncome, setShowIncome] = useState(initialView === 'income');
  // Перехід з Огляду: одразу показуємо потрібний блок.
  useEffect(() => {
    if (!initialView) return;
    const id = initialView === 'income' ? 'income-card' : initialView === 'expense' ? 'all-cats' : '';
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }, [initialView]);
  const [preset, setPreset] = useState<Preset>('month');
  const [from, setFrom] = useState(() => `${shiftMonth(month, -2)}-01`);
  const [to, setTo] = useState(() => todayISO());
  const [cats, setCats] = useState<Set<string>>(new Set());
  const [showCats, setShowCats] = useState(false);
  const [trendCur, setTrendCur] = useState<CurrencyCode>('UAH');
  const [openCat, setOpenCat] = useState<string | null>(null);
  const [editTx, setEditTx] = useState<string | null>(null);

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
  const trend =
    typeof period === 'string' ? monthlyTrendIn(scoped, month, 6, trendCur) : monthlyTrendIn(scoped, months.slice(-24), 0, trendCur);
  const cmp = compareWithPrevious(scoped, month, todayISO());
  const totalDiff = cmp.current - cmp.previous;
  const prevName = MONTH_INSTRUMENTAL[Number(cmp.prevMonth.slice(5, 7)) - 1];
  const rangeLabel =
    typeof period === 'string'
      ? ''
      : months.length > 1
        ? `${shortMonthYear(months[0])} – ${shortMonthYear(months[months.length - 1])}`
        : shortMonthYear(months[0]);

  const toExpenses = () => document.getElementById('all-cats')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  /** З графіка: відкрити доходи або витрати вибраного місяця. */
  function openMonth(m: string, kind: 'income' | 'expense') {
    onMonthChange(m);
    setPreset('month');
    setOpenCat(null);
    if (kind === 'income') setShowIncome(true);
    setTimeout(() => document.getElementById(kind === 'income' ? 'income-card' : 'all-cats')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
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

      <SummaryTiles summary={uah} onIncome={() => setShowIncome(!showIncome)} incomeOpen={showIncome} onExpense={toExpenses} />
      {others.map((s) => (
        <SummaryTiles key={s.currency} summary={s} onIncome={() => setShowIncome(!showIncome)} incomeOpen={showIncome} onExpense={toExpenses} />
      ))}

      {showIncome && (
        <IncomeCard
          period={period}
          cats={cats}
          editTx={editTx}
          setEditTx={setEditTx}
          onInflows={() => onNavigate('budgets', 'inflows')}
          onToggle={(id, internal) => {
            const t = raw.transactions.find((x) => x.id === id);
            if (t) dispatch({ type: 'transaction/upsert', transaction: { ...t, internal } });
          }}
        />
      )}

      <section className="card">
        {structure.length ? (
          <Donut
            slices={structure}
            total={uah.expense}
            onSelect={(key) => {
              if (key === 'rest') return;
              setOpenCat(key === 'none' ? NONE : key);
              setTimeout(() => document.getElementById('all-cats')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
            }}
          />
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
        <section className="card" id="all-cats">
          <h2>Витрати: {rangeLabel || formatMonth(month).replace(' р.', '').toLowerCase()}</h2>
          <ul className="rows">
            {all.map((c) => {
              const key = c.categoryId ?? NONE;
              const isOpen = openCat === key;
              const txs = isOpen
                ? expandSplits(scoped.transactions)
                    .filter((t) => t.type === 'expense' && (t.categoryId ?? NONE) === key && inPeriod(t.date, period))
                    .filter((t) => (data.accounts.find((a) => a.id === t.accountId)?.currency ?? 'UAH') === 'UAH')
                    .sort((a, b) => b.amount - a.amount)
                : [];
              return (
                <li key={key} className="cat-row">
                  <button className="cat-row-btn" onClick={() => setOpenCat(isOpen ? null : key)} aria-expanded={isOpen}>
                    <CategoryIcon category={c.category} size="sm" />
                    <span className="grow">{c.category?.name ?? 'Без категорії'}</span>
                    <span className="muted small">{Math.round((c.total / uah.expense) * 100)} %</span>
                    <strong className="amount">{formatMoney(c.total)}</strong>
                  </button>
                  {isOpen && (
                    <ul className="cat-txs">
                      {txs.slice(0, 50).map((t) => {
                        const baseId = t.id.split('#')[0];
                        const original = raw.transactions.find((x) => x.id === baseId);
                        if (editTx === baseId && original)
                          return (
                            <li key={t.id}>
                              <TransactionForm key={baseId} initial={original} onDone={() => setEditTx(null)} />
                            </li>
                          );
                        return (
                          <li key={t.id}>
                            <button className="tx-btn" onClick={() => setEditTx(baseId)} title="Відкрити і змінити">
                              <span className="muted">
                                {t.date.slice(8, 10)}.{t.date.slice(5, 7)}
                              </span>
                              <span className="grow ellipsis">
                                {t.note || 'Без опису'}
                                {t.tags?.length ? <span className="tx-tags"> #{t.tags.join(' #')}</span> : null}
                              </span>
                              <span className="amount">{formatMoney(t.amount)}</span>
                            </button>
                          </li>
                        );
                      })}
                      {txs.length > 50 && <li className="muted small">Ще {txs.length - 50}…</li>}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <TagsCard period={period} />

      <section className="card">
        <div className="trend-head">
          <h2>{typeof period === 'string' ? 'Динаміка за 6 місяців' : 'Динаміка по місяцях'}</h2>
          <div className="chip-wrap" role="tablist" aria-label="Валюта показу">
            {(['UAH', 'USD', 'EUR'] as CurrencyCode[]).map((c) => (
              <button
                key={c}
                role="tab"
                aria-selected={trendCur === c}
                className={`chip${trendCur === c ? ' on' : ''}`}
                disabled={c !== 'UAH' && !data.rates?.[c as 'USD' | 'EUR']}
                onClick={() => setTrendCur(c)}
              >
                {c === 'UAH' ? '₴' : c === 'USD' ? '$' : '€'}
              </button>
            ))}
          </div>
        </div>
        <TrendChart points={trend} currency={trendCur} onOpen={openMonth} />
        {trendCur !== 'UAH' && <p className="muted small">Усі рахунки, переведено за поточним курсом НБУ.</p>}
      </section>
    </div>
  );
}

/** Доходи за період: з яких операцій складається сума, по рахунках. Можна позначити «не дохід». */
function IncomeCard({
  period,
  cats,
  editTx,
  setEditTx,
  onToggle,
  onInflows,
}: {
  period: Period;
  cats: Set<string>;
  editTx: string | null;
  setEditTx: (id: string | null) => void;
  onToggle: (id: string, internal: boolean) => void;
  onInflows: () => void;
}) {
  const { data, dispatch } = useFinance();
  const [showBank, setShowBank] = useState(false);
  const fromInflows = inflowIncomeMonths(data);
  const periodMonths = monthsOf(period).filter((m) => fromInflows.has(m));
  const inflowRows = (data.inflows ?? [])
    .filter((x) => received(x) && periodMonths.includes(x.month))
    .sort((a, b) => (a.date ?? a.month).localeCompare(b.date ?? b.month));
  const inflowSum = inflowRows.reduce((s, x) => s + receivedOwn(x), 0);
  const allBank = periodMonths.length === monthsOf(period).length;
  const txs = data.transactions
    .filter((t) => t.type === 'income' && inPeriod(t.date, period))
    .filter((t) => !periodMonths.includes(t.date.slice(0, 7)) || showBank)
    .filter((t) => cats.size === 0 || cats.has(t.categoryId ?? NONE))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.amount - a.amount));
  const groups = data.accounts
    .map((a) => ({ account: a, items: txs.filter((t) => t.accountId === a.id) }))
    .filter((g) => g.items.length > 0);
  const hidden = txs.filter((t) => t.internal).length;
  return (
    <section className="card income-card" id="income-card">
      <h2>З чого складаються доходи</h2>
      <div className="chip-wrap income-source" role="tablist" aria-label="Звідки брати доходи">
        <span className="muted small">Доходи рахувати:</span>
        <button role="tab" aria-selected={data.incomeSource !== 'bank'} className={`chip${data.incomeSource !== 'bank' ? ' on' : ''}`} onClick={() => dispatch({ type: 'incomeSource/set', value: 'auto' })}>
          з «Надходжень»
        </button>
        <button role="tab" aria-selected={data.incomeSource === 'bank'} className={`chip${data.incomeSource === 'bank' ? ' on' : ''}`} onClick={() => dispatch({ type: 'incomeSource/set', value: 'bank' })}>
          з банку
        </button>
      </div>
      {periodMonths.length > 0 && (
        <div className="income-group">
          <div className="income-group-head">
            <strong className="grow">Оплати клієнтів («Надходження»)</strong>
            <strong className="amount">{formatMoney(inflowSum)}</strong>
          </div>
          <ul className="cat-txs">
            {inflowRows.map((x) => (
              <li key={x.id}>
                <span className="muted">{x.date ? `${x.date.slice(8, 10)}.${x.date.slice(5, 7)}` : x.month.slice(5, 7)}</span>
                <span className="grow ellipsis">
                  {x.client}
                  {receivedOwn(x) !== received(x) && <span className="muted small"> · усього {formatMoney(received(x))} з рекламним бюджетом</span>}
                </span>
                <span className="amount">{formatMoney(receivedOwn(x))}</span>
              </li>
            ))}
          </ul>
          <button className="btn text" onClick={onInflows}>
            Відкрити «Надходження» ›
          </button>
          <p className="muted small">
            {allBank ? 'За цей період' : `За ${periodMonths.length === 1 ? 'цей місяць' : 'ці місяці'}`} доходом вважаються оплати клієнтів із «Надходжень».
            Зарахування на рахунки (рекламні бюджети клієнтів, обмін валют, перекази) не додаються.{' '}
            <button className="link-btn inline" onClick={() => setShowBank(!showBank)}>
              {showBank ? 'Сховати зарахування на рахунки' : 'Показати зарахування на рахунки'}
            </button>
          </p>
        </div>
      )}
      {(!allBank || showBank) && <p className="muted small">
        Зняття з банок, перекази між своїми картками, скасування й повернення покупок не рахуються доходом. Натисніть «Не дохід», якщо бачите таку операцію. Якщо лише частина платежу ваша (решта — рекламний бюджет клієнта), відкрийте операцію і розбийте її.
        {hidden > 0 && ` Уже не враховано: ${hidden}.`}
      </p>}
      {groups.length === 0 && periodMonths.length === 0 && <Empty>Доходів за цей період немає.</Empty>}
      {groups.map(({ account, items }) => {
        const counted = items.reduce((s, t) => s + ownAmount(t), 0);
        return (
          <div key={account.id} className="income-group">
            <div className="income-group-head">
              <strong className="grow">{account.name}</strong>
              <strong className="amount">{formatMoney(counted, account.currency)}</strong>
            </div>
            <ul className="cat-txs">
              {items.map((t) => {
                if (editTx === t.id)
                  return (
                    <li key={t.id}>
                      <TransactionForm key={t.id} initial={t} onDone={() => setEditTx(null)} />
                    </li>
                  );
                const cat = data.categories.find((c) => c.id === t.categoryId);
                return (
                  <li key={t.id} className={t.internal ? 'is-internal' : undefined}>
                    <button className="tx-btn" onClick={() => setEditTx(t.id)} title="Відкрити і змінити">
                      <span className="muted">
                        {t.date.slice(8, 10)}.{t.date.slice(5, 7)}
                      </span>
                      <span className="grow ellipsis">
                        {t.note || cat?.name || 'Без опису'}
                        {t.internal && <span className="muted small"> · не дохід</span>}
                        {!t.internal && ownAmount(t) !== t.amount && (
                          <span className="muted small"> · мій дохід {formatMoney(ownAmount(t), account.currency)}</span>
                        )}
                      </span>
                      <span className="amount">{formatMoney(t.amount, account.currency)}</span>
                    </button>
                    <button className="btn text small-btn" onClick={() => onToggle(t.id, !t.internal)}>
                      {t.internal ? 'Повернути' : 'Не дохід'}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
