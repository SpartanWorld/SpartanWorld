import { Pause, Pencil, Play, Repeat, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { centsToInput, formatMoney, monthOf, newId, parseAmount, shiftMonth, todayISO } from '../lib/finance';
import { CategoryIcon } from '../lib/icons';
import { nextDueDate, recurringMonthlyTotals } from '../lib/recurring';
import type { Recurring } from '../lib/types';
import { Empty, PrimaryAction } from './ui';

export function formatDay(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(new Date(y, m - 1, d));
}

function RecurringForm({ initial, onDone }: { initial?: Recurring; onDone: () => void }) {
  const { data, dispatch } = useFinance();
  const accounts = data.accounts.filter((a) => !a.archived || a.id === initial?.accountId);
  const [type, setType] = useState<Recurring['type']>(initial?.type ?? 'expense');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount) : '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [accountId, setAccountId] = useState(initial?.accountId ?? accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [day, setDay] = useState(String(initial?.day ?? Number(todayISO().slice(8))));
  const [startMonth, setStartMonth] = useState(initial?.startMonth ?? monthOf(todayISO()));
  const [error, setError] = useState('');
  const categories = data.categories.filter((c) => c.kind === type);

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parseAmount(amount);
    const d = Number(day);
    if (!note.trim()) return setError('Вкажіть назву, напр. «Netflix» або «Оренда».');
    if (cents === null || cents <= 0) return setError('Вкажіть суму більшу за нуль.');
    if (!accountId) return setError('Спершу створіть рахунок.');
    if (!Number.isInteger(d) || d < 1 || d > 31) return setError('День місяця має бути від 1 до 31.');
    if (!/^\d{4}-\d{2}$/.test(startMonth)) return setError('Вкажіть місяць початку.');
    const r: Recurring = {
      id: initial?.id ?? newId(),
      type,
      amount: cents,
      note: note.trim(),
      accountId,
      day: d,
      startMonth,
      paused: initial?.paused,
    };
    if (categoryId && categories.some((c) => c.id === categoryId)) r.categoryId = categoryId;
    // Якщо змінили місяць початку — рахуємо з нього заново, інакше зберігаємо прогрес.
    if (initial?.lastApplied && initial.startMonth === startMonth) r.lastApplied = initial.lastApplied;
    dispatch({ type: 'recurring/upsert', recurring: r });
    onDone();
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{initial ? 'Редагувати регулярний платіж' : 'Новий регулярний платіж'}</h2>
      <div className="segmented">
        <button type="button" className={type === 'expense' ? 'seg active expense' : 'seg'} onClick={() => setType('expense')}>
          Витрата
        </button>
        <button type="button" className={type === 'income' ? 'seg active income' : 'seg'} onClick={() => setType('income')}>
          Дохід
        </button>
      </div>
      <div className="grid">
        <label>
          Назва
          <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="напр. Netflix, Оренда" />
        </label>
        <label>
          Сума
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
        </label>
        <label>
          Рахунок
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </label>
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
        <label>
          День місяця
          <input type="number" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label>
          Починаючи з
          <input type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
        </label>
      </div>
      <p className="muted small">
        Операція створюватиметься автоматично щомісяця в цей день. Якщо день уже минув, операцію за цей місяць буде
        створено одразу.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onDone}>
          Скасувати
        </button>
        <button type="submit" className="btn">
          Зберегти
        </button>
      </div>
    </form>
  );
}

/** Після паузи не створюємо пропущені місяці заднім числом. */
function togglePause(r: Recurring): Recurring {
  if (!r.paused) return { ...r, paused: true };
  const prev = shiftMonth(monthOf(todayISO()), -1);
  const lastApplied = !r.lastApplied || r.lastApplied < prev ? (r.startMonth <= prev ? prev : r.lastApplied) : r.lastApplied;
  return { ...r, paused: false, lastApplied };
}

export function RecurringView() {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Recurring | 'new' | null>(null);
  const list = [...(data.recurring ?? [])].sort((a, b) => nextDueDate(a).localeCompare(nextDueDate(b)));
  const totals = recurringMonthlyTotals(data);

  return (
    <>
      {editing ? (
        <RecurringForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      ) : (
        <PrimaryAction label="Новий регулярний платіж" onClick={() => setEditing('new')} />
      )}

      {list.length > 0 && (
        <div className="tiles two">
          <div className="tile expense">
            <span>Обовʼязкові витрати / міс</span>
            <strong>{formatMoney(-totals.expense)}</strong>
          </div>
          <div className="tile income">
            <span>Регулярні доходи / міс</span>
            <strong>+{formatMoney(totals.income)}</strong>
          </div>
        </div>
      )}

      {list.length === 0 && !editing && (
        <Empty>
          Додайте підписки, оренду, комуналку чи зарплату. Вони створюватимуться самі щомісяця, і ви бачитимете, скільки
          грошей уже «розписано».
        </Empty>
      )}

      <div className="account-list">
        {list.map((r) => {
          const category = data.categories.find((c) => c.id === r.categoryId);
          const account = data.accounts.find((a) => a.id === r.accountId);
          return (
            <article key={r.id} className={r.paused ? 'account-card archived' : 'account-card'}>
              {category ? (
                <CategoryIcon category={category} size="lg" />
              ) : (
                <span className="cat-icon lg neutral">
                  <Repeat aria-hidden />
                </span>
              )}
              <div className="grow min0">
                <h3 className="ellipsis">{r.note}</h3>
                <div className="muted small">
                  {r.paused ? `На паузі · ${r.day} числа` : `Наступний: ${formatDay(nextDueDate(r))}`} · {account?.name ?? '?'}
                </div>
              </div>
              <strong className={`amount big ${r.type}`}>
                {r.type === 'income' ? '+' : ''}
                {formatMoney(r.type === 'expense' ? -r.amount : r.amount, account?.currency)}
              </strong>
              <span className="row-actions">
                <button
                  className="icon-btn sm"
                  aria-label={r.paused ? 'Відновити' : 'Пауза'}
                  onClick={() => dispatch({ type: 'recurring/upsert', recurring: togglePause(r) })}
                >
                  {r.paused ? <Play /> : <Pause />}
                </button>
                <button className="icon-btn sm" aria-label="Змінити" onClick={() => setEditing(r)}>
                  <Pencil />
                </button>
                <button
                  className="icon-btn sm danger"
                  aria-label="Видалити"
                  onClick={() =>
                    confirm(`Видалити «${r.note}»? Уже створені операції залишаться.`) &&
                    dispatch({ type: 'recurring/delete', id: r.id })
                  }
                >
                  <Trash2 />
                </button>
              </span>
            </article>
          );
        })}
      </div>
    </>
  );
}
