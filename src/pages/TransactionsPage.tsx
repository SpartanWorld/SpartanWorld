import { ArrowLeftRight, Download, Pencil, Repeat, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { EMPTY_FILTER, matchesFilter, transactionsToCsv, type TxFilter } from '../lib/csvExport';
import { useState } from 'react';
import type { PageProps } from '../App';
import { MonthPicker } from '../components/MonthPicker';
import { TransactionForm } from '../components/TransactionForm';
import { allTags } from '../lib/tags';
import { RecurringView } from '../components/RecurringView';
import { SubscriptionsCard } from '../components/SubscriptionsCard';
import { Empty, PageHeader, PrimaryAction, Tabs } from '../components/ui';
import { useFinance } from '../lib/context';
import { formatMoney, monthOf, sortTransactions } from '../lib/finance';
import { CategoryIcon } from '../lib/icons';
import type { Transaction } from '../lib/types';

export function TransactionRow({
  t,
  onEdit,
  onDelete,
}: {
  t: Transaction;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { data } = useFinance();
  const account = data.accounts.find((a) => a.id === t.accountId);
  const currency = account?.currency ?? 'UAH';
  const category = t.categoryId ? data.categories.find((c) => c.id === t.categoryId) : undefined;
  const to = t.type === 'transfer' ? data.accounts.find((a) => a.id === t.toAccountId) : undefined;
  const title =
    t.type === 'transfer'
      ? 'Переказ'
      : t.splits?.length
        ? t.splits.map((p) => data.categories.find((c) => c.id === p.categoryId)?.name ?? 'Без категорії').join(' + ')
        : (category?.name ?? 'Без категорії');
  const sub =
    t.type === 'transfer'
      ? `${account?.name ?? '?'} → ${to?.name ?? '?'}`
      : [t.tags?.map((x) => `#${x}`).join(' '), t.note, account?.name].filter(Boolean).join(' · ');
  const amount = t.type === 'expense' ? -t.amount : t.amount;

  return (
    <li className="tx-row">
      {t.type === 'transfer' ? (
        <span className="cat-icon md neutral">
          <ArrowLeftRight aria-hidden />
        </span>
      ) : (
        <CategoryIcon category={category} />
      )}
      <div className="grow min0">
        <div className="tx-title">{title}</div>
        <div className="muted small ellipsis">
          {t.recurringId && <Repeat aria-hidden size={12} className="inline-icon" />}
          {sub}
        </div>
      </div>
      <strong className={`amount ${t.type}`}>
        {t.type === 'income' ? '+' : ''}
        {formatMoney(amount, currency)}
      </strong>
      {(onEdit || onDelete) && (
        <span className="row-actions">
          {onEdit && (
            <button className="icon-btn sm" aria-label="Змінити" onClick={onEdit}>
              <Pencil />
            </button>
          )}
          {onDelete && (
            <button className="icon-btn sm danger" aria-label="Видалити" onClick={onDelete}>
              <Trash2 />
            </button>
          )}
        </span>
      )}
    </li>
  );
}

function dayLabel(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', weekday: 'short' }).format(
    new Date(y, m - 1, d),
  );
}

export function TransactionsPage(props: PageProps) {
  const [view, setView] = useState<'history' | 'recurring'>(props.initialView === 'recurring' ? 'recurring' : 'history');
  return (
    <div className="stack">
      <PageHeader title={view === 'history' ? 'Транзакції' : 'Регулярні платежі'}>
        {view === 'history' && <MonthPicker month={props.month} onChange={props.onMonthChange} />}
      </PageHeader>
      <Tabs
        value={view}
        onChange={setView}
        options={[
          ['history', 'Історія'],
          ['recurring', 'Регулярні'],
        ]}
      />
      {view === 'history' ? (
        <HistoryView month={props.month} />
      ) : (
        <>
          <SubscriptionsCard />
          <RecurringView />
        </>
      )}
    </div>
  );
}

function HistoryView({ month }: { month: string }) {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filter, setFilter] = useState<TxFilter>(EMPTY_FILTER);
  const activeFilters = [filter.type, filter.accountId, filter.categoryId, filter.tag].filter(Boolean).length;
  const tagList = allTags(data);

  const accountById = new Map(data.accounts.map((a) => [a.id, a]));
  const categoryById = new Map(data.categories.map((c) => [c.id, c]));
  const q = query.trim().toLowerCase();

  const items = sortTransactions(data.transactions).filter((t) => {
    if (monthOf(t.date) !== month) return false;
    if (!matchesFilter(t, filter)) return false;
    if (!q) return true;
    return [t.note, t.categoryId && categoryById.get(t.categoryId)?.name, accountById.get(t.accountId)?.name, ...(t.tags ?? []).map((x) => `#${x}`)]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const total = items.reduce(
    (acc, t) => {
      const cur = accountById.get(t.accountId)?.currency ?? 'UAH';
      if (cur !== 'UAH' || t.type === 'transfer') return acc;
      return t.type === 'income' ? { ...acc, income: acc.income + t.amount } : { ...acc, expense: acc.expense + t.amount };
    },
    { income: 0, expense: 0 },
  );

  function exportCsv() {
    const blob = new Blob([transactionsToCsv(data, [...items].reverse())], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transactions-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const groups: Array<[string, Transaction[]]> = [];
  for (const t of items) {
    const last = groups[groups.length - 1];
    if (last && last[0] === t.date) last[1].push(t);
    else groups.push([t.date, [t]]);
  }

  return (
    <>
      {editing ? (
        <TransactionForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      ) : (
        <PrimaryAction label="Нова транзакція" onClick={() => setEditing('new')} />
      )}

      <div className="search-row">
        <label className="search">
          <Search aria-hidden size={18} />
          <input placeholder="Пошук" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button
          className={activeFilters ? 'square-btn active' : 'square-btn'}
          aria-label="Фільтри"
          aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}
        >
          <SlidersHorizontal aria-hidden />
          {activeFilters > 0 && <span className="badge">{activeFilters}</span>}
        </button>
        <button className="square-btn" aria-label="Експорт у CSV" title="Експорт у CSV (Excel)" onClick={exportCsv} disabled={!items.length}>
          <Download aria-hidden />
        </button>
      </div>

      {showFilters && (
        <div className="card form filters">
          <div className="grid">
            <label>
              Тип
              <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value as TxFilter['type'] })}>
                <option value="">Усі</option>
                <option value="expense">Витрати</option>
                <option value="income">Доходи</option>
                <option value="transfer">Перекази</option>
              </select>
            </label>
            <label>
              Рахунок
              <select value={filter.accountId} onChange={(e) => setFilter({ ...filter, accountId: e.target.value })}>
                <option value="">Усі</option>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Категорія
              <select value={filter.categoryId} onChange={(e) => setFilter({ ...filter, categoryId: e.target.value })}>
                <option value="">Усі</option>
                <option value="none">Без категорії</option>
                {data.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {tagList.length > 0 && (
              <label>
                Тег
                <select value={filter.tag ?? ''} onChange={(e) => setFilter({ ...filter, tag: e.target.value })}>
                  <option value="">Усі</option>
                  {tagList.map((tag) => (
                    <option key={tag} value={tag}>
                      #{tag}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {activeFilters > 0 && (
            <button className="btn text" onClick={() => setFilter(EMPTY_FILTER)}>
              <X aria-hidden size={16} /> Скинути фільтри
            </button>
          )}
        </div>
      )}

      {(q || activeFilters > 0) && items.length > 0 && (
        <p className="muted small filter-total">
          Знайдено: {items.length} · доходи {formatMoney(total.income)} · витрати {formatMoney(total.expense)}
        </p>
      )}

      {groups.length === 0 && <Empty>{q ? 'Нічого не знайдено.' : 'Транзакцій за цей місяць немає.'}</Empty>}
      {groups.map(([date, list]) => (
        <section key={date} className="card tight">
          <h3 className="day-head">{dayLabel(date)}</h3>
          <ul className="rows">
            {list.map((t) => (
              <TransactionRow
                key={t.id}
                t={t}
                onEdit={() => setEditing(t)}
                onDelete={() => confirm('Видалити транзакцію?') && dispatch({ type: 'transaction/delete', id: t.id })}
              />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
