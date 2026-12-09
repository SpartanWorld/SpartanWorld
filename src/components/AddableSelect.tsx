import { Check, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useFinance } from '../lib/context';
import { newId } from '../lib/finance';
import type { CategoryKind, CurrencyCode } from '../lib/types';

const ADD = '__add__';
const PALETTE = ['#2f5d3a', '#6b8f5e', '#8fae84', '#b5483f', '#c98b6b', '#d4a84f', '#7c6a9a', '#4f7b8a', '#a9b8a0'];

/**
 * Випадаючий список з пунктом «+ Додати…»: новий варіант вводиться тут же, без переходу на інший екран.
 * `onAdd` створює варіант і повертає його значення.
 */
export function AddableSelect({
  value,
  onChange,
  children,
  addLabel = '+ Додати…',
  placeholder = 'Назва',
  onAdd,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
  addLabel?: string;
  placeholder?: string;
  onAdd: (name: string) => string;
  ariaLabel?: string;
  className?: string;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  if (adding) {
    const commit = () => {
      const name = text.trim();
      if (name) onChange(onAdd(name));
      setAdding(false);
      setText('');
    };
    return (
      <span className={`addable${className ? ` ${className}` : ''}`}>
        <input
          autoFocus
          value={text}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
            if (e.key === 'Escape') setAdding(false);
          }}
        />
        <button type="button" className="icon-btn sm" aria-label="Додати" onClick={commit}>
          <Check aria-hidden />
        </button>
        <button type="button" className="icon-btn sm" aria-label="Скасувати" onClick={() => setAdding(false)}>
          <X aria-hidden />
        </button>
      </span>
    );
  }
  return (
    <select
      className={className}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => (e.target.value === ADD ? setAdding(true) : onChange(e.target.value))}
    >
      {children}
      <option value={ADD}>{addLabel}</option>
    </select>
  );
}

/** Список категорій одного виду з можливістю створити нову. */
export function CategorySelect({
  kind,
  value,
  onChange,
  empty = 'Без категорії',
  ariaLabel,
  only,
}: {
  kind: CategoryKind;
  value: string;
  onChange: (id: string) => void;
  empty?: string | null;
  ariaLabel?: string;
  /** Обмежити список (напр. категорії без бюджету). */
  only?: (id: string) => boolean;
}) {
  const { data, dispatch } = useFinance();
  const list = data.categories.filter((c) => c.kind === kind && (!only || only(c.id) || c.id === value));
  return (
    <AddableSelect
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      addLabel="+ Нова категорія…"
      placeholder="Назва категорії"
      onAdd={(name) => {
        const same = data.categories.find((c) => c.kind === kind && c.name.toLowerCase() === name.toLowerCase());
        if (same) return same.id;
        const id = newId();
        const color = PALETTE[data.categories.length % PALETTE.length];
        dispatch({ type: 'category/upsert', category: { id, name, kind, color } });
        return id;
      }}
    >
      {empty !== null && <option value="">{empty}</option>}
      {list.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </AddableSelect>
  );
}

/** Список рахунків з можливістю створити новий (гривневий за замовчуванням). */
export function AccountSelect({
  value,
  onChange,
  exclude,
  ariaLabel,
  currency = 'UAH',
}: {
  value: string;
  onChange: (id: string) => void;
  exclude?: string;
  ariaLabel?: string;
  currency?: CurrencyCode;
}) {
  const { data, dispatch } = useFinance();
  const list = data.accounts.filter((a) => (!a.archived || a.id === value) && a.id !== exclude);
  return (
    <AddableSelect
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      addLabel="+ Новий рахунок…"
      placeholder="Назва рахунку"
      onAdd={(name) => {
        const id = newId();
        dispatch({ type: 'account/upsert', account: { id, name, currency, initialBalance: 0 } });
        return id;
      }}
    >
      {list.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name} ({a.currency})
        </option>
      ))}
    </AddableSelect>
  );
}
