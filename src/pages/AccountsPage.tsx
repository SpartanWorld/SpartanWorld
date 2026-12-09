import { Archive, ArchiveRestore, GripVertical, Pencil, Trash2, Wallet } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { CapitalView } from '../components/CapitalView';
import { DebtsView } from '../components/DebtsView';
import { Empty, PageHeader, PrimaryAction, Tabs } from '../components/ui';
import { useFinance } from '../lib/context';
import { accountBalance, centsToInput, CURRENCIES, formatMoney, newId } from '../lib/finance';
import { toUAH } from '../lib/rates';
import { useDragOrder } from '../lib/useDragOrder';
import type { Account, CurrencyCode } from '../lib/types';

/** Як parseAmount, але дозволяє мінус (наприклад, кредитна картка). */
function parseSigned(value: string): number | null {
  const v = value.replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{0,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}

export function AccountsPage() {
  const [view, setView] = useState<'accounts' | 'capital' | 'debts'>(() => {
    const v = localStorage.getItem('finance-app:accounts-view');
    return v === 'capital' || v === 'debts' ? v : 'accounts';
  });
  const choose = (v: 'accounts' | 'capital' | 'debts') => {
    localStorage.setItem('finance-app:accounts-view', v);
    setView(v);
  };
  return (
    <div className="stack">
      <PageHeader title={view === 'capital' ? 'Капітал' : view === 'debts' ? 'Борги' : 'Рахунки'} />
      <Tabs
        value={view}
        onChange={choose}
        options={[
          ['accounts', 'Рахунки'],
          ['capital', 'Капітал'],
          ['debts', 'Борги'],
        ]}
      />
      {view === 'capital' ? <CapitalView /> : view === 'debts' ? <DebtsView /> : <AccountsList />}
    </div>
  );
}

function AccountsList() {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('UAH');
  const [initial, setInitial] = useState('0');
  const [error, setError] = useState('');

  const dnd = useDragOrder(
    data.accounts.map((a) => a.id),
    (order) => dispatch({ type: 'accounts/reorder', order }),
  );
  const shown = dnd.order.map((id) => data.accounts.find((a) => a.id === id)!).filter(Boolean);
  const used = (id: string) => data.transactions.some((t) => t.accountId === id || t.toAccountId === id);

  function open(a: Account | 'new' | null) {
    setEditing(a);
    const acc = a === 'new' ? null : a;
    setName(acc?.name ?? '');
    setCurrency(acc?.currency ?? 'UAH');
    setInitial(acc ? centsToInput(acc.initialBalance) : '0');
    setError('');
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parseSigned(initial || '0');
    if (!name.trim()) return setError('Вкажіть назву.');
    if (cents === null) return setError('Некоректний початковий баланс.');
    const base = editing && editing !== 'new' ? editing : null;
    dispatch({
      type: 'account/upsert',
      account: { ...base, id: base?.id ?? newId(), name: name.trim(), currency, initialBalance: cents },
    });
    open(null);
  }

  function remove(a: Account) {
    if (used(a.id)) {
      if (confirm('На рахунку є транзакції, тож його не можна видалити. Архівувати?'))
        dispatch({ type: 'account/upsert', account: { ...a, archived: true } });
    } else if (confirm(`Видалити рахунок «${a.name}»?`)) {
      dispatch({ type: 'account/delete', id: a.id });
    }
  }

  const editingAccount = editing && editing !== 'new' ? editing : null;

  return (
    <>

      {editing ? (
        <form className="card form" onSubmit={submit}>
          <h2>{editingAccount ? `Редагувати «${editingAccount.name}»` : 'Новий рахунок'}</h2>
          <div className="grid">
            <label>
              Назва
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="напр. Монобанк" />
            </label>
            <label>
              Валюта
              <select
                value={currency}
                disabled={!!editingAccount && used(editingAccount.id)}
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
            <button type="button" className="btn ghost" onClick={() => open(null)}>
              Скасувати
            </button>
            <button type="submit" className="btn">
              {editingAccount ? 'Зберегти' : 'Додати'}
            </button>
          </div>
        </form>
      ) : (
        <PrimaryAction label="Новий рахунок" onClick={() => open('new')} />
      )}

      {data.accounts.length === 0 && <Empty>Рахунків ще немає.</Empty>}
      <div className="account-list">
        {shown.map((a) => {
          const b = accountBalance(a, data.transactions);
          const inUAH = a.currency !== 'UAH' ? toUAH(b, a.currency, data.rates) : null;
          return (
            <article
              key={a.id}
              ref={dnd.ref(a.id)}
              className={`account-card${a.archived ? ' archived' : ''}${dnd.dragging === a.id ? ' dragging' : ''}`}
            >
              <span className="drag-handle" aria-label="Перетягніть, щоб змінити порядок" title="Перетягніть" {...dnd.handle(a.id)}>
                <GripVertical aria-hidden size={18} />
              </span>
              <span className="cat-icon lg neutral">
                <Wallet aria-hidden />
              </span>
              <div className="grow min0">
                <h3>{a.name}</h3>
                <div className="muted small">
                  {a.currency}
                  {a.archived ? ' · в архіві' : ''}
                  {inUAH !== null ? ` · ≈ ${formatMoney(inUAH)}` : ''}
                </div>
              </div>
              <strong className={b < 0 ? 'amount expense big' : 'amount big'}>{formatMoney(b, a.currency)}</strong>
              <span className="row-actions">
                <button className="icon-btn sm" aria-label="Змінити" onClick={() => open(a)}>
                  <Pencil />
                </button>
                {a.archived ? (
                  <button
                    className="icon-btn sm"
                    aria-label="Відновити з архіву"
                    onClick={() => dispatch({ type: 'account/upsert', account: { ...a, archived: false } })}
                  >
                    <ArchiveRestore />
                  </button>
                ) : (
                  <button
                    className="icon-btn sm danger"
                    aria-label={used(a.id) ? 'Архівувати' : 'Видалити'}
                    onClick={() => remove(a)}
                  >
                    {used(a.id) ? <Archive /> : <Trash2 />}
                  </button>
                )}
              </span>
            </article>
          );
        })}
      </div>
    </>
  );
}
