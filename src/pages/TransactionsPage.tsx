import { ArrowLeftRight, Pencil, Repeat, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { PageProps } from '../App';
import { MonthPicker } from '../components/MonthPicker';
import { TransactionForm } from '../components/TransactionForm';
import { RecurringView } from '../components/RecurringView';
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
  const title = t.type === 'transfer' ? 'Переказ' : (category?.name ?? 'Без категорії');
  const sub =
    t.type === 'transfer'
      ? `${account?.name ?? '?'} → ${to?.name ?? '?'}`
      : [t.note, account?.name].filter(Boolean).join(' · ');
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
  const [view, setView] = useState<'history' | 'recurring'>('history');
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
      {view === 'history' ? <HistoryView month={props.month} /> : <RecurringView />}
    </div>
  );
}

function HistoryView({ month }: { month: string }) {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const [query, setQuery] = useState('');

  const accountById = new Map(data.accounts.map((a) => [a.id, a]));
  const categoryById = new Map(data.categories.map((c) => [c.id, c]));
  const q = query.trim().toLowerCase();

  const items = sortTransactions(data.transactions).filter((t) => {
    if (monthOf(t.date) !== month) return false;
    if (!q) return true;
    return [t.note, t.categoryId && categoryById.get(t.categoryId)?.name, accountById.get(t.accountId)?.name]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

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

      <label className="search">
        <Search aria-hidden size={18} />
        <input placeholder="Пошук за нотаткою, категорією, рахунком" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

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
