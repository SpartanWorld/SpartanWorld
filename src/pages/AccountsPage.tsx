import { Archive, ArchiveRestore, Coins, Eye, EyeOff, GripVertical, Pencil, Plus, Trash2, Wallet } from 'lucide-react';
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
interface Unit {
  key: string;
  name: string;
  accounts: Account[];
  grouped: boolean;
}

/** Рахунки однієї групи (напр. «Готівка» в ₴, $ і €) показуємо однією карткою. */
function toUnits(accounts: Account[]): Unit[] {
  const units: Unit[] = [];
  const byGroup = new Map<string, Unit>();
  for (const a of accounts) {
    if (a.group) {
      const u = byGroup.get(a.group);
      if (u) {
        u.accounts.push(a);
        continue;
      }
      const unit = { key: `g:${a.group}`, name: a.group, accounts: [a], grouped: true };
      byGroup.set(a.group, unit);
      units.push(unit);
    } else units.push({ key: a.id, name: a.name, accounts: [a], grouped: false });
  }
  return units;
}

function AccountsList() {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('UAH');
  const [initial, setInitial] = useState('0');
  const [exclude, setExclude] = useState(false);
  const [error, setError] = useState('');
  const [addLine, setAddLine] = useState<{ unit: string; currency: CurrencyCode; amount: string } | null>(null);
  const [editLine, setEditLine] = useState<{ id: string; text: string } | null>(null);

  const units = toUnits(data.accounts);
  const dnd = useDragOrder(
    units.map((u) => u.key),
    (order) => dispatch({ type: 'accounts/reorder', order: order.flatMap((k) => units.find((u) => u.key === k)?.accounts.map((a) => a.id) ?? []) }),
  );
  const shown = dnd.order.map((k) => units.find((u) => u.key === k)!).filter(Boolean);
  const used = (id: string) => data.transactions.some((t) => t.accountId === id || t.toAccountId === id);
  const balanceOf = (a: Account) => accountBalance(a, data.transactions);

  function open(a: Account | 'new' | null) {
    setEditing(a);
    const acc = a === 'new' ? null : a;
    setName(acc?.name ?? '');
    setCurrency(acc?.currency ?? 'UAH');
    setInitial(acc ? centsToInput(acc.initialBalance) : '0');
    setExclude(!!acc?.excludeFromTotal);
    setError('');
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parseSigned(initial || '0');
    if (!name.trim()) return setError('Вкажіть назву.');
    if (cents === null) return setError('Некоректний початковий баланс.');
    const base = editing && editing !== 'new' ? editing : null;
    const account: Account = { ...base, id: base?.id ?? newId(), name: name.trim(), currency, initialBalance: cents };
    if (exclude) account.excludeFromTotal = true;
    else delete account.excludeFromTotal;
    // Перейменування групового рахунку перейменовує і групу.
    if (base?.group) {
      const g = base.group;
      for (const a of data.accounts.filter((x) => x.group === g && x.id !== account.id))
        dispatch({ type: 'account/upsert', account: { ...a, group: name.trim(), name: name.trim(), excludeFromTotal: account.excludeFromTotal } });
      account.group = name.trim();
    }
    dispatch({ type: 'account/upsert', account });
    open(null);
  }

  function remove(a: Account) {
    if (used(a.id)) {
      if (confirm('На рахунку є транзакції, тож його не можна видалити. Архівувати?'))
        dispatch({ type: 'account/upsert', account: { ...a, archived: true } });
    } else if (confirm(`Видалити ${a.group ? `рядок ${a.currency} з «${a.group}»` : `рахунок «${a.name}»`}?`)) {
      dispatch({ type: 'account/delete', id: a.id });
    }
  }

  function toggleExclude(u: Unit) {
    const next = !u.accounts.every((a) => a.excludeFromTotal);
    for (const a of u.accounts) {
      const acc = { ...a };
      if (next) acc.excludeFromTotal = true;
      else delete acc.excludeFromTotal;
      dispatch({ type: 'account/upsert', account: acc });
    }
  }

  function saveLine(u: Unit) {
    if (!addLine) return;
    const cents = parseSigned(addLine.amount || '0');
    if (cents === null) return;
    const first = u.accounts[0];
    const group = first.group ?? first.name;
    if (!first.group) dispatch({ type: 'account/upsert', account: { ...first, group } });
    const same = u.accounts.find((a) => a.currency === addLine.currency);
    if (same) setBalance(same, cents);
    else
      dispatch({
        type: 'account/upsert',
        account: {
          id: newId(),
          name: group,
          group,
          currency: addLine.currency,
          initialBalance: cents,
          ...(first.excludeFromTotal ? { excludeFromTotal: true } : {}),
        },
      });
    setAddLine(null);
  }

  /** Задати поточний залишок рядка (для готівки простіше, ніж рахувати початковий). */
  function setBalance(a: Account, target: number) {
    const delta = target - balanceOf(a);
    if (delta !== 0) dispatch({ type: 'account/upsert', account: { ...a, initialBalance: a.initialBalance + delta } });
  }

  const editingAccount = editing && editing !== 'new' ? editing : null;

  return (
    <>
      {editing ? (
        <form className="card form" onSubmit={submit}>
          <h2>{editingAccount ? `Редагувати «${editingAccount.group ?? editingAccount.name}»` : 'Новий рахунок'}</h2>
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
            <label className="check wide inline-check">
              <input type="checkbox" checked={exclude} onChange={(e) => setExclude(e.target.checked)} />
              Не враховувати в загальному балансі (запаси)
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
        {shown.map((u) => {
          const a = u.accounts[0];
          const excluded = u.accounts.every((x) => x.excludeFromTotal);
          const archived = u.accounts.every((x) => x.archived);
          const live = u.accounts.filter((x) => !x.archived);
          const totalUAH = live.reduce((s, x) => s + (toUAH(balanceOf(x), x.currency, data.rates) ?? 0), 0);
          const totalEUR = data.rates?.EUR ? Math.round(totalUAH / data.rates.EUR) : null;
          const single = !u.grouped;
          const b = balanceOf(a);
          const inUAH = single && a.currency !== 'UAH' ? toUAH(b, a.currency, data.rates) : null;
          const canLines = !u.accounts.some((x) => x.monoId);
          return (
            <article
              key={u.key}
              ref={dnd.ref(u.key)}
              className={`account-card${archived ? ' archived' : ''}${excluded ? ' excluded' : ''}${dnd.dragging === u.key ? ' dragging' : ''}${u.grouped ? ' grouped' : ''}`}
            >
              <span className="drag-handle" aria-label="Перетягніть, щоб змінити порядок" title="Перетягніть" {...dnd.handle(u.key)}>
                <GripVertical aria-hidden size={18} />
              </span>
              <span className="cat-icon lg neutral">{u.grouped ? <Coins aria-hidden /> : <Wallet aria-hidden />}</span>
              <div className="grow min0">
                <h3>{u.name}</h3>
                <div className="muted small">
                  {single ? a.currency : u.accounts.map((x) => x.currency).join(' · ')}
                  {archived ? ' · в архіві' : ''}
                  {excluded ? ' · запаси, не в балансі' : ''}
                  {inUAH !== null ? ` · ≈ ${formatMoney(inUAH)}` : ''}
                  {u.grouped && totalEUR !== null ? ` · ≈ ${formatMoney(totalEUR, 'EUR')}` : ''}
                </div>
              </div>
              <strong className={(single ? b : totalUAH) < 0 ? 'amount expense big' : 'amount big'}>
                {single ? formatMoney(b, a.currency) : `≈ ${formatMoney(totalUAH)}`}
              </strong>
              <span className="row-actions">
                <button
                  className={`icon-btn sm${excluded ? ' on' : ''}`}
                  aria-label={excluded ? 'Враховувати в загальному балансі' : 'Не враховувати в загальному балансі'}
                  title={excluded ? 'Не в балансі — натисніть, щоб враховувати' : 'Прибрати з загального балансу'}
                  onClick={() => toggleExclude(u)}
                >
                  {excluded ? <EyeOff /> : <Eye />}
                </button>
                {canLines && (
                  <button
                    className="icon-btn sm"
                    aria-label="Додати валюту"
                    title="Додати рядок в іншій валюті"
                    onClick={() => setAddLine({ unit: u.key, currency: CURRENCIES.find((c) => !u.accounts.some((x) => x.currency === c)) ?? 'USD', amount: '' })}
                  >
                    <Plus />
                  </button>
                )}
                <button className="icon-btn sm" aria-label="Змінити" onClick={() => open(a)}>
                  <Pencil />
                </button>
                {single &&
                  (a.archived ? (
                    <button
                      className="icon-btn sm"
                      aria-label="Відновити з архіву"
                      onClick={() => dispatch({ type: 'account/upsert', account: { ...a, archived: false } })}
                    >
                      <ArchiveRestore />
                    </button>
                  ) : (
                    <button className="icon-btn sm danger" aria-label={used(a.id) ? 'Архівувати' : 'Видалити'} onClick={() => remove(a)}>
                      {used(a.id) ? <Archive /> : <Trash2 />}
                    </button>
                  ))}
              </span>
              {u.grouped && (
                <ul className="account-lines">
                  {live.map((x) => {
                    const v = balanceOf(x);
                    return (
                      <li key={x.id}>
                        <span className="cur">{x.currency}</span>
                        {editLine?.id === x.id ? (
                          <input
                            className="plan-cell-input"
                            autoFocus
                            inputMode="decimal"
                            value={editLine.text}
                            aria-label={`Залишок ${x.currency}`}
                            onChange={(e) => setEditLine({ id: x.id, text: e.target.value })}
                            onBlur={() => {
                              const c = parseSigned(editLine.text || '0');
                              if (c !== null) setBalance(x, c);
                              setEditLine(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                              if (e.key === 'Escape') setEditLine(null);
                            }}
                          />
                        ) : (
                          <button className="line-amount" title="Змінити залишок" onClick={() => setEditLine({ id: x.id, text: centsToInput(v) })}>
                            {formatMoney(v, x.currency)}
                          </button>
                        )}
                        <span className="muted small">{x.currency !== 'UAH' ? `≈ ${formatMoney(toUAH(v, x.currency, data.rates) ?? 0)}` : ''}</span>
                        <button className="icon-btn sm danger" aria-label={`Прибрати ${x.currency}`} onClick={() => remove(x)}>
                          {used(x.id) ? <Archive /> : <Trash2 />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {addLine?.unit === u.key && (
                <form
                  className="account-addline"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveLine(u);
                  }}
                >
                  <select value={addLine.currency} onChange={(e) => setAddLine({ ...addLine, currency: e.target.value as CurrencyCode })} aria-label="Валюта">
                    {CURRENCIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <input autoFocus inputMode="decimal" placeholder="Скільки є" value={addLine.amount} onChange={(e) => setAddLine({ ...addLine, amount: e.target.value })} aria-label="Сума" />
                  <button type="submit" className="btn sm">
                    Додати
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => setAddLine(null)}>
                    Скасувати
                  </button>
                </form>
              )}
            </article>
          );
        })}
      </div>
      {data.accounts.some((x) => x.excludeFromTotal) && (
        <p className="muted small center">
          <EyeOff size={13} aria-hidden /> — рахунок не входить у загальний баланс (запаси). Натисніть +, щоб додати рядок в іншій валюті.
        </p>
      )}
    </>
  );
}
