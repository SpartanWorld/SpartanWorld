import { useState, type FormEvent } from 'react';
import { merchantOf } from '../lib/rules';
import { useFinance } from '../lib/context';
import { centsToInput, newId, parseAmount, todayISO } from '../lib/finance';
import type { Transaction, TransactionType } from '../lib/types';

const TYPE_LABELS: Record<TransactionType, string> = {
  expense: 'Витрата',
  income: 'Дохід',
  transfer: 'Переказ',
};

interface Props {
  initial?: Transaction;
  onDone: () => void;
}

export function TransactionForm({ initial, onDone }: Props) {
  const { data, dispatch } = useFinance();
  const accounts = data.accounts.filter((a) => !a.archived || a.id === initial?.accountId);

  const [type, setType] = useState<TransactionType>(initial?.type ?? 'expense');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount) : '');
  const [accountId, setAccountId] = useState(initial?.accountId ?? accounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(
    initial?.toAccountId ?? accounts.find((a) => a.id !== accountId)?.id ?? '',
  );
  const [toAmount, setToAmount] = useState(
    initial?.toAmount !== undefined ? centsToInput(initial.toAmount) : '',
  );
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [note, setNote] = useState(initial?.note ?? '');
  const [client, setClient] = useState(initial?.client ?? '');
  const [error, setError] = useState('');
  const merchant = merchantOf(note);
  const existingRule = (data.rules ?? []).find((r) => r.match.toLowerCase() === merchant.toLowerCase());
  const [remember, setRemember] = useState(false);
  const canRemember = type !== 'transfer' && !!categoryId && merchant.length >= 3 && existingRule?.categoryId !== categoryId;

  const categories = data.categories.filter((c) => c.kind === (type === 'income' ? 'income' : 'expense'));
  const from = data.accounts.find((a) => a.id === accountId);
  const to = data.accounts.find((a) => a.id === toAccountId);
  const crossCurrency = type === 'transfer' && from && to && from.currency !== to.currency;

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parseAmount(amount);
    if (cents === null || cents <= 0) return setError('Вкажіть суму більшу за нуль.');
    if (!accountId) return setError('Спершу створіть рахунок.');
    if (!date) return setError('Вкажіть дату.');

    const tx: Transaction = { id: initial?.id ?? newId(), type, amount: cents, accountId, date };
    if (note.trim()) tx.note = note.trim();
    if (type === 'income' && client.trim()) tx.client = client.trim();
    if (type === 'transfer') {
      if (!toAccountId || toAccountId === accountId)
        return setError('Оберіть інший рахунок для переказу.');
      tx.toAccountId = toAccountId;
      if (crossCurrency) {
        const toCents = parseAmount(toAmount);
        if (toCents === null || toCents <= 0) return setError('Вкажіть суму зарахування.');
        tx.toAmount = toCents;
      }
    } else if (categoryId && categories.some((c) => c.id === categoryId)) {
      tx.categoryId = categoryId;
    }
    dispatch({ type: 'transaction/upsert', transaction: tx });
    if (remember && canRemember) {
      dispatch({ type: 'rule/upsert', rule: { id: existingRule?.id ?? newId(), match: merchant, categoryId } });
      dispatch({ type: 'rules/apply' });
    }
    onDone();
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{initial ? 'Редагувати транзакцію' : 'Нова транзакція'}</h2>
      <div className="segmented">
        {(Object.keys(TYPE_LABELS) as TransactionType[]).map((t) => (
          <button
            type="button"
            key={t}
            className={t === type ? `seg active ${t}` : 'seg'}
            onClick={() => setType(t)}
          >
            {TYPE_LABELS[t]}
          </button>
        ))}
      </div>
      <div className="grid">
        <label>
          Сума{from ? `, ${from.currency}` : ''}
          <input
            inputMode="decimal"
            autoFocus
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label>
          Дата
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          {type === 'transfer' ? 'З рахунку' : 'Рахунок'}
          <select
            value={accountId}
            onChange={(e) => {
              const id = e.target.value;
              setAccountId(id);
              if (toAccountId === id) setToAccountId(accounts.find((a) => a.id !== id)?.id ?? '');
            }}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </label>
        {type === 'transfer' ? (
          <label>
            На рахунок
            <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
              {accounts
                .filter((a) => a.id !== accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <label>
            Категорія
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Без категорії</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {crossCurrency && (
          <label>
            Зараховано, {to!.currency}
            <input
              inputMode="decimal"
              placeholder="0"
              value={toAmount}
              onChange={(e) => setToAmount(e.target.value)}
            />
          </label>
        )}
        {type === 'income' && (
          <label className="wide">
            Клієнт
            <input value={client} onChange={(e) => setClient(e.target.value)} placeholder="визначиться з опису" />
          </label>
        )}
        <label className="wide">
          Нотатка
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="необовʼязково" />
        </label>
      </div>
      {canRemember && (
        <label className="check remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Завжди ставити цю категорію для «{merchant}» (і змінити в схожих операціях)
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onDone}>
          Скасувати
        </button>
        <button type="submit" className="btn">{initial ? 'Зберегти' : 'Додати'}</button>
      </div>
    </form>
  );
}
