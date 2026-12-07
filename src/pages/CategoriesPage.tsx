import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { newId } from '../lib/finance';
import type { Category, CategoryKind } from '../lib/types';

export function CategoriesPage() {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [color, setColor] = useState('#3d85c6');

  function startEdit(c: Category | null) {
    setEditing(c);
    setName(c?.name ?? '');
    setKind(c?.kind ?? 'expense');
    setColor(c?.color ?? '#3d85c6');
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    dispatch({
      type: 'category/upsert',
      category: { id: editing?.id ?? newId(), name: name.trim(), kind, color },
    });
    startEdit(null);
  }

  function remove(c: Category) {
    if (confirm(`Видалити категорію «${c.name}»? Операції залишаться без категорії.`))
      dispatch({ type: 'category/delete', id: c.id });
  }

  const section = (k: CategoryKind, title: string) => (
    <section className="card">
      <h2>{title}</h2>
      <ul className="list">
        {data.categories
          .filter((c) => c.kind === k)
          .map((c) => (
            <li key={c.id}>
              <span className="dot" style={{ background: c.color }} />
              <div className="tx-main">{c.name}</div>
              <div className="row-actions">
                <button className="link" onClick={() => startEdit(c)}>
                  Змінити
                </button>
                <button className="link danger" onClick={() => remove(c)}>
                  Видалити
                </button>
              </div>
            </li>
          ))}
      </ul>
    </section>
  );

  return (
    <div className="stack">
      {section('expense', 'Категорії витрат')}
      {section('income', 'Категорії доходів')}
      <form className="card form" onSubmit={submit}>
        <h2>{editing ? `Редагувати «${editing.name}»` : 'Нова категорія'}</h2>
        <div className="grid">
          <label>
            Назва
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Тип
            <select value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)}>
              <option value="expense">Витрата</option>
              <option value="income">Дохід</option>
            </select>
          </label>
          <label>
            Колір
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </label>
        </div>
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
