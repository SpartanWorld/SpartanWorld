import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { accountBalance, centsToInput, CURRENCIES, formatMoney, newId } from '../lib/finance';
import type { Account, CurrencyCode } from '../lib/types';

/** Як parseAmount, але дозволяє мінус (наприклад, кредитна картка). */
function parseSigned(value: string): number | null {
  const v = value.replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{0,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}

export function AccountsPage() {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('UAH');
  const [initial, setInitial] = useState('0');
  const [error, setError] = useState('');

  function startEdit(a: Account | null) {
    setEditing(a);
    setName(a?.name ?? '');
    setCurrency(a?.currency ?? 'UAH');
    setInitial(a ? centsToInput(a.initialBalance) : '0');
    setError('');
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parseSigned(initial || '0');
    if (!name.trim()) return setError('Вкажіть назву.');
    if (cents === null) return setError('Некоректний початковий баланс.');
    dispatch({
      type: 'account/upsert',
      account: { ...editing, id: editing?.id ?? newId(), name: name.trim(), currency, initialBalance: cents },
    });
    startEdit(null);
  }

  function remove(a: Account) {
    const used = data.transactions.some((t) => t.accountId === a.id || t.toAccountId === a.id);
    if (used) {
      if (confirm('На рахунку є операції, тож його не можна видалити. Архівувати?'))
        dispatch({ type: 'account/upsert', account: { ...a, archived: true } });
    } else if (confirm(`Видалити рахунок «${a.name}»?`)) {
      dispatch({ type: 'account/delete', id: a.id });
    }
  }

  const hasTransactions = editing && data.transactions.some((t) => t.accountId === editing.id || t.toAccountId === editing.id);

  return (
    <div className="stack">
      <section className="card">
        <h2>Рахунки</h2>
        <ul className="list">
          {data.accounts.map((a) => {
            const b = accountBalance(a, data.transactions);
            return (
              <li key={a.id} className={a.archived ? 'archived' : ''}>
                <div className="tx-main">
                  <div>
                    {a.name} {a.archived && <span className="muted small">(архів)</span>}
                  </div>
                  <div className="muted small">{a.currency}</div>
                </div>
                <div className={b < 0 ? 'negative' : ''}>{formatMoney(b, a.currency)}</div>
                <div className="row-actions">
                  <button className="link" onClick={() => startEdit(a)}>
                    Змінити
                  </button>
                  {a.archived ? (
                    <button
                      className="link"
                      onClick={() => dispatch({ type: 'account/upsert', account: { ...a, archived: false } })}
                    >
                      Відновити
                    </button>
                  ) : (
                    <button className="link danger" onClick={() => remove(a)}>
                      Видалити
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <form className="card form" onSubmit={submit}>
        <h2>{editing ? `Редагувати «${editing.name}»` : 'Новий рахунок'}</h2>
        <div className="grid">
          <label>
            Назва
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="напр. Монобанк" />
          </label>
          <label>
            Валюта
            <select
              value={currency}
              disabled={!!hasTransactions}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Початковий баланс
            <input inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="actions">
          {editing && (
            <button type="button" className="secondary" onClick={() => startEdit(null)}>
              Скасувати
            </button>
          )}
          <button type="submit">{editing ? 'Зберегти' : 'Додати'}</button>
        </div>
      </form>
    </div>
  );
}
