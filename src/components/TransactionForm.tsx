import { Plus, Split, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { merchantOf } from '../lib/rules';
import { allTags, parseTags } from '../lib/tags';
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
  const [tags, setTags] = useState((initial?.tags ?? []).join(', '));
  const [planItemId, setPlanItemId] = useState(initial?.planItemId ?? '');
  const known = allTags(data).slice(0, 8);
  const current = parseTags(tags);
  const toggleTag = (tag: string) =>
    setTags((current.includes(tag) ? current.filter((x) => x !== tag) : [...current, tag]).join(', '));
  const [error, setError] = useState('');
  const [splits, setSplits] = useState<Array<{ categoryId: string; amount: string; note: string }>>(
    initial?.splits?.map((p) => ({ categoryId: p.categoryId ?? '', amount: centsToInput(p.amount), note: p.note ?? '' })) ?? [],
  );
  const total = parseAmount(amount) ?? 0;
  const splitSum = splits.reduce((s, p) => s + (parseAmount(p.amount) ?? 0), 0);
  const startSplit = () => {
    const half = Math.floor(total / 2);
    setSplits([
      { categoryId, amount: centsToInput(total - half), note: '' },
      { categoryId: '', amount: centsToInput(half), note: '' },
    ]);
  };
  const merchant = merchantOf(note);
  const existingRule = (data.rules ?? []).find((r) => r.match.toLowerCase() === merchant.toLowerCase());
  const [remember, setRemember] = useState(false);
  const canRemember = type !== 'transfer' && splits.length === 0 && !!categoryId && merchant.length >= 3 && existingRule?.categoryId !== categoryId;

  const planItems = (data.plan ?? []).filter((p) => p.month === date.slice(0, 7) && p.name);
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? '';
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

    // Зберігаємо службові поля (importKey тощо), які форма не показує.
    const base: Partial<Transaction> = { ...(initial ?? {}) };
    for (const k of ['note', 'client', 'tags', 'toAccountId', 'toAmount', 'splits', 'categoryId', 'planItemId'] as const) delete base[k];
    const tx: Transaction = { ...base, id: initial?.id ?? newId(), type, amount: cents, accountId, date };
    const item = planItems.find((p) => p.id === planItemId);
    if (type === 'expense' && item) tx.planItemId = item.id;
    if (note.trim()) tx.note = note.trim();
    if (type === 'income' && client.trim()) tx.client = client.trim();
    if (current.length) tx.tags = current;
    if (type === 'transfer') {
      if (!toAccountId || toAccountId === accountId)
        return setError('Оберіть інший рахунок для переказу.');
      tx.toAccountId = toAccountId;
      if (crossCurrency) {
        const toCents = parseAmount(toAmount);
        if (toCents === null || toCents <= 0) return setError('Вкажіть суму зарахування.');
        tx.toAmount = toCents;
      }
    } else if (splits.length > 0) {
      const parts = splits.map((p) => ({ categoryId: p.categoryId || undefined, amount: parseAmount(p.amount) ?? 0, note: p.note.trim() || undefined }));
      if (parts.some((p) => p.amount <= 0)) return setError('Кожна частина має бути більшою за нуль.');
      const sum = parts.reduce((s, p) => s + p.amount, 0);
      if (sum !== cents) return setError(`Частини разом ${centsToInput(sum)}, а сума операції ${centsToInput(cents)}.`);
      tx.splits = parts.map((p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as typeof p);
      if (parts[0].categoryId) tx.categoryId = parts[0].categoryId;
    } else if (categoryId && categories.some((c) => c.id === categoryId)) {
      tx.categoryId = categoryId;
    } else if (type === 'expense' && item) {
      tx.categoryId = item.categoryId;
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
        ) : splits.length > 0 ? null : (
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
        {type === 'expense' && splits.length === 0 && planItems.length > 0 && (
          <label>
            Пункт плану
            <select
              value={planItemId}
              onChange={(e) => {
                setPlanItemId(e.target.value);
                const it = planItems.find((p) => p.id === e.target.value);
                if (it && !categoryId) setCategoryId(it.categoryId);
              }}
            >
              <option value="">— за категорією</option>
              {planItems.map((p) => (
                <option key={p.id} value={p.id}>
                  {catName(p.categoryId)} → {p.name}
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
        <label className="wide">
          Теги
          <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="напр. відпустка, ремонт" />
        </label>
        {known.length > 0 && (
          <div className="wide chip-wrap tag-chips">
            {known.map((tag) => (
              <button type="button" key={tag} className={current.includes(tag) ? 'chip on' : 'chip'} onClick={() => toggleTag(tag)}>
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>
      {type !== 'transfer' &&
        (splits.length === 0 ? (
          <button type="button" className="link-btn" disabled={total <= 0} onClick={startSplit}>
            <Split size={15} aria-hidden /> Розбити на кілька категорій
          </button>
        ) : (
          <div className="split-box">
            <div className="split-head">
              <strong>Розбивка</strong>
              <span className={splitSum === total ? 'muted small' : 'negative small'}>
                {splitSum === total ? 'Сходиться' : `Лишилось розподілити ${centsToInput(total - splitSum)}`}
              </span>
            </div>
            {splits.map((p, i) => (
              <div key={i} className="split-row">
                <select
                  value={p.categoryId}
                  aria-label={`Категорія частини ${i + 1}`}
                  onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, categoryId: e.target.value } : x)))}
                >
                  <option value="">Без категорії</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  inputMode="decimal"
                  aria-label={`Сума частини ${i + 1}`}
                  value={p.amount}
                  onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                />
                <button
                  type="button"
                  className="icon-btn sm danger"
                  aria-label={`Прибрати частину ${i + 1}`}
                  onClick={() => setSplits(splits.length <= 2 ? [] : splits.filter((_, j) => j !== i))}
                >
                  <X />
                </button>
                <input
                  className="split-note"
                  placeholder="Нотатка до частини"
                  value={p.note}
                  onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))}
                />
              </div>
            ))}
            <button
              type="button"
              className="link-btn"
              onClick={() => setSplits([...splits, { categoryId: '', amount: centsToInput(Math.max(0, total - splitSum)), note: '' }])}
            >
              <Plus size={15} aria-hidden /> Додати частину
            </button>
          </div>
        ))}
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
