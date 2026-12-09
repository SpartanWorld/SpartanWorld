import { Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { RulesCard } from '../components/RulesCard';
import { PageHeader, PrimaryAction } from '../components/ui';
import { useFinance } from '../lib/context';
import { newId } from '../lib/finance';
import { CATEGORY_ICONS, CategoryIcon } from '../lib/icons';
import type { Category, CategoryKind } from '../lib/types';

const PALETTE = ['#1f3d2b', '#2f5d3a', '#6b8f5e', '#8fae84', '#b5483f', '#c98b6b', '#d4a84f', '#7c6a9a', '#4f7b8a', '#a9b8a0'];

export function CategoriesPage() {
  const { data, dispatch } = useFinance();
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [color, setColor] = useState(PALETTE[1]);
  const [icon, setIcon] = useState('other');

  function open(c: Category | 'new' | null) {
    setEditing(c);
    const cat = c === 'new' ? null : c;
    setName(cat?.name ?? '');
    setKind(cat?.kind ?? 'expense');
    setColor(cat?.color ?? PALETTE[1]);
    setIcon(cat?.icon ?? 'other');
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const id = editing && editing !== 'new' ? editing.id : newId();
    dispatch({ type: 'category/upsert', category: { id, name: name.trim(), kind, color, icon } });
    open(null);
  }

  function remove(c: Category) {
    if (confirm(`Видалити категорію «${c.name}»? Транзакції залишаться без категорії.`))
      dispatch({ type: 'category/delete', id: c.id });
  }

  const section = (k: CategoryKind, title: string) => (
    <section className="card">
      <h2>{title}</h2>
      <ul className="rows">
        {data.categories
          .filter((c) => c.kind === k)
          .map((c) => (
            <li key={c.id}>
              <CategoryIcon category={c} />
              <span className="grow">{c.name}</span>
              <span className="row-actions">
                <button className="icon-btn sm" aria-label="Змінити" onClick={() => open(c)}>
                  <Pencil />
                </button>
                <button className="icon-btn sm danger" aria-label="Видалити" onClick={() => remove(c)}>
                  <Trash2 />
                </button>
              </span>
            </li>
          ))}
      </ul>
    </section>
  );

  return (
    <div className="stack">
      <PageHeader title="Категорії" />
      {editing ? (
        <form className="card form" onSubmit={submit}>
          <h2>{editing !== 'new' ? `Редагувати «${editing.name}»` : 'Нова категорія'}</h2>
          <div className="grid">
            <label>
              Назва
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Тип
              <select value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)}>
                <option value="expense">Витрата</option>
                <option value="income">Дохід</option>
              </select>
            </label>
          </div>
          <div className="field-label">Іконка</div>
          <div className="icon-grid">
            {Object.entries(CATEGORY_ICONS).map(([key, Icon]) => (
              <button
                type="button"
                key={key}
                aria-label={key}
                aria-pressed={icon === key}
                className={icon === key ? 'pick active' : 'pick'}
                onClick={() => setIcon(key)}
              >
                <Icon aria-hidden />
              </button>
            ))}
          </div>
          <div className="field-label">Колір</div>
          <div className="swatches">
            {PALETTE.map((c) => (
              <button
                type="button"
                key={c}
                aria-label={c}
                aria-pressed={color === c}
                className={color === c ? 'swatch-btn active' : 'swatch-btn'}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Свій колір" />
          </div>
          <div className="preview">
            <CategoryIcon category={{ name, color, icon }} /> {name || 'Попередній перегляд'}
          </div>
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => open(null)}>
              Скасувати
            </button>
            <button type="submit" className="btn">
              {editing !== 'new' ? 'Зберегти' : 'Додати'}
            </button>
          </div>
        </form>
      ) : (
        <PrimaryAction label="Нова категорія" onClick={() => open('new')} />
      )}
      {section('expense', 'Витрати')}
      {section('income', 'Доходи')}
      <RulesCard />
    </div>
  );
}
