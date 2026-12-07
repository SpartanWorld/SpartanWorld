import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { budgetProgress, centsToInput, formatMoney, parseAmount, type BudgetProgress } from '../lib/finance';

export function BudgetBar({ progress }: { progress: BudgetProgress }) {
  const { category, spent, budget, remaining, ratio } = progress;
  const state = ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok';
  return (
    <div>
      <div className="bar-label">
        <span>{category?.name ?? '?'}</span>
        <span>
          {formatMoney(spent)} з {formatMoney(budget.limit)}
        </span>
      </div>
      <div className="bar-track">
        <div className={`bar-fill budget-${state}`} style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
      </div>
      <div className={`small ${remaining < 0 ? 'negative' : 'muted'}`}>
        {remaining < 0 ? `Перевищено на ${formatMoney(-remaining)}` : `Залишок ${formatMoney(remaining)}`}
      </div>
    </div>
  );
}

export function BudgetsPage({ month }: { month: string }) {
  const { data, dispatch } = useFinance();
  const progress = budgetProgress(data, month);
  const free = data.categories.filter(
    (c) => c.kind === 'expense' && !data.budgets.some((b) => b.categoryId === c.id),
  );
  const [categoryId, setCategoryId] = useState('');
  const [limit, setLimit] = useState('');
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parseAmount(limit);
    const cat = categoryId || free[0]?.id;
    if (!cat) return setError('Оберіть категорію.');
    if (cents === null || cents <= 0) return setError('Вкажіть ліміт більший за нуль.');
    dispatch({ type: 'budget/set', budget: { categoryId: cat, limit: cents } });
    setLimit('');
    setCategoryId('');
    setError('');
  }

  function edit(categoryId: string, current: number) {
    const value = prompt('Новий місячний ліміт, грн', centsToInput(current));
    if (value === null) return;
    const cents = parseAmount(value);
    if (cents !== null && cents > 0) dispatch({ type: 'budget/set', budget: { categoryId, limit: cents } });
  }

  return (
    <div className="stack">
      <section className="card">
        <h2>Місячні ліміти витрат</h2>
        <p className="muted small">
          Ліміт діє щомісяця. Враховуються витрати з гривневих рахунків.
        </p>
        {progress.length === 0 && <p className="muted">Бюджетів ще немає.</p>}
        <ul className="bars">
          {progress.map((p) => (
            <li key={p.budget.categoryId} className="budget-row">
              <BudgetBar progress={p} />
              <div className="row-actions">
                <button className="link" onClick={() => edit(p.budget.categoryId, p.budget.limit)}>
                  Змінити
                </button>
                <button
                  className="link danger"
                  onClick={() => dispatch({ type: 'budget/delete', categoryId: p.budget.categoryId })}
                >
                  Видалити
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {free.length > 0 && (
        <form className="card form" onSubmit={submit}>
          <h2>Новий бюджет</h2>
          <div className="grid">
            <label>
              Категорія
              <select value={categoryId || free[0].id} onChange={(e) => setCategoryId(e.target.value)}>
                {free.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Ліміт на місяць, грн
              <input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="0.00" />
            </label>
          </div>
          {error && <p className="error">{error}</p>}
          <div className="actions">
            <button type="submit">Додати</button>
          </div>
        </form>
      )}
    </div>
  );
}
