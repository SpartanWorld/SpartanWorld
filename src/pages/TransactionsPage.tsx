import { useState } from 'react';
import { TransactionForm } from '../components/TransactionForm';
import { useFinance } from '../lib/context';
import { formatMoney, monthOf, sortTransactions } from '../lib/finance';
import type { Transaction } from '../lib/types';

export function TransactionsPage({ month }: { month: string }) {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const [query, setQuery] = useState('');

  const accountById = new Map(data.accounts.map((a) => [a.id, a]));
  const categoryById = new Map(data.categories.map((c) => [c.id, c]));
  const q = query.trim().toLowerCase();

  const items = sortTransactions(data.transactions).filter((t) => {
    if (monthOf(t.date) !== month) return false;
    if (!q) return true;
    const haystack = [
      t.note,
      t.categoryId && categoryById.get(t.categoryId)?.name,
      accountById.get(t.accountId)?.name,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  function remove(t: Transaction) {
    if (confirm('Видалити операцію?')) dispatch({ type: 'transaction/delete', id: t.id });
  }

  return (
    <div className="stack">
      {editing ? (
        <TransactionForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      ) : (
        <div className="toolbar">
          <button onClick={() => setEditing('new')}>+ Додати операцію</button>
          <input
            className="search"
            placeholder="Пошук за нотаткою, категорією, рахунком"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      <section className="card">
        {items.length === 0 ? (
          <p className="muted">Операцій за цей місяць немає.</p>
        ) : (
          <ul className="list tx-list">
            {items.map((t) => {
              const account = accountById.get(t.accountId);
              const currency = account?.currency ?? 'UAH';
              const category = t.categoryId ? categoryById.get(t.categoryId) : undefined;
              const title =
                t.type === 'transfer'
                  ? `Переказ → ${accountById.get(t.toAccountId ?? '')?.name ?? '?'}`
                  : (category?.name ?? 'Без категорії');
              const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '';
              return (
                <li key={t.id}>
                  <span className="dot" style={{ background: category?.color ?? '#bbb' }} />
                  <div className="tx-main">
                    <div>{title}</div>
                    <div className="muted small">
                      {t.date} · {account?.name ?? '?'}
                      {t.note ? ` · ${t.note}` : ''}
                    </div>
                  </div>
                  <div className={`tx-amount ${t.type}`}>
                    {sign}
                    {formatMoney(t.amount, currency)}
                  </div>
                  <div className="row-actions">
                    <button className="link" onClick={() => setEditing(t)}>
                      Змінити
                    </button>
                    <button className="link danger" onClick={() => remove(t)}>
                      Видалити
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
