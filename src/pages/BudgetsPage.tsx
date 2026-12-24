import { Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { PageProps } from '../App';
import type { Budget } from '../lib/types';
import { MonthPicker } from '../components/MonthPicker';
import { InflowsView } from '../components/InflowsView';
import { GoalsView } from '../components/GoalsView';
import { PlanView } from '../components/PlanView';
import { TaxView } from '../components/TaxView';
import { Empty, PageHeader, PrimaryAction, ProgressBar, Tabs } from '../components/ui';
import { useFinance } from '../lib/context';
import { budgetProgress, centsToInput, formatMoney, parseAmount, type BudgetProgress } from '../lib/finance';
import { CategoryIcon } from '../lib/icons';
import { CategorySelect } from '../components/AddableSelect';

function amountNoSymbol(cents: number) {
  return formatMoney(cents).replace(/\s?₴$/, '');
}

export function BudgetCard({
  progress,
  onEdit,
  onDelete,
}: {
  progress: BudgetProgress;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { category, spent, budget, remaining, ratio } = progress;
  const over = ratio > 1;
  return (
    <article className={over ? 'budget-card over' : 'budget-card'}>
      <CategoryIcon category={category} size="lg" />
      <div className="budget-body">
        <div className="budget-top">
          <h3>{category?.name ?? '?'}</h3>
          <div className="budget-amount">
            {amountNoSymbol(spent)} <span className="muted">/ {formatMoney(budget.limit)}</span>
          </div>
        </div>
        <div className="budget-bar">
          <ProgressBar ratio={ratio} tone={over ? 'over' : 'ok'} />
          <span className="pct">{Number.isFinite(ratio) ? Math.round(ratio * 100) : '∞'} %</span>
        </div>
        {budget.myShare !== undefined && (
          <div className="muted small budget-shared">
            Спільний бюджет · моя частка {formatMoney(budget.myShare)}, інші {formatMoney(Math.max(0, budget.limit - budget.myShare))}
          </div>
        )}
        <div className="budget-foot">
          <span className={over ? 'negative' : 'muted'}>
            {over ? `Перевищено на ${formatMoney(-remaining)}` : `Залишок ${formatMoney(remaining)}`}
          </span>
          {(onEdit || onDelete) && (
            <span className="row-actions">
              {onEdit && (
                <button className="icon-btn sm" aria-label="Змінити ліміт" onClick={onEdit}>
                  <Pencil />
                </button>
              )}
              {onDelete && (
                <button className="icon-btn sm danger" aria-label="Видалити бюджет" onClick={onDelete}>
                  <Trash2 />
                </button>
              )}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

type View = 'plan' | 'inflows' | 'taxes' | 'limits' | 'goals';

export function BudgetsPage(props: PageProps) {
  const [view, setView] = useState<View>(
    props.initialView === 'goals' || props.initialView === 'limits' || props.initialView === 'taxes' || props.initialView === 'inflows' ? props.initialView : 'plan',
  );
  return (
    <div className="stack">
      <PageHeader title={view === 'goals' ? 'Цілі' : 'Бюджет'}>
        {view !== 'goals' && <MonthPicker month={props.month} onChange={props.onMonthChange} />}
      </PageHeader>
      <Tabs
        value={view}
        onChange={setView}
        options={[
          ['plan', 'План'],
          ['inflows', 'Надходження'],
          ['taxes', 'Податки'],
          ['limits', 'Ліміти'],
          ['goals', 'Цілі'],
        ]}
      />
      {view === 'plan' ? (
        <PlanView month={props.month} onView={setView} />
      ) : view === 'inflows' ? (
        <InflowsView month={props.month} />
      ) : view === 'taxes' ? (
        <TaxView
          month={props.month}
          onMonth={props.onMonthChange}
          onOpen={(m, to) => {
            props.onMonthChange(m);
            if (to === 'transactions') return props.onNavigate('transactions');
            setView('inflows');
            window.scrollTo({ top: 0 });
          }}
        />
      ) : view === 'limits' ? <BudgetsView month={props.month} /> : <GoalsView />}
    </div>
  );
}

function BudgetsView({ month }: { month: string }) {
  const { data, stats, dispatch } = useFinance();
  const progress = budgetProgress(stats, month).sort((a, b) => b.ratio - a.ratio);
  const [form, setForm] = useState<{ categoryId: string; limit: string; editing: boolean; shared: boolean; myShare: string } | null>(null);
  const [error, setError] = useState('');

  const free = data.categories.filter(
    (c) => c.kind === 'expense' && (!data.budgets.some((b) => b.categoryId === c.id) || c.id === form?.categoryId),
  );

  function openNew() {
    setError('');
    const first = data.categories.find((c) => c.kind === 'expense' && !data.budgets.some((b) => b.categoryId === c.id));
    setForm({ categoryId: first?.id ?? '', limit: '', editing: false, shared: false, myShare: '' });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const cents = parseAmount(form.limit);
    if (!form.categoryId) return setError('Оберіть категорію.');
    if (cents === null || cents <= 0) return setError('Вкажіть ліміт більший за нуль.');
    const budget: Budget = { categoryId: form.categoryId, limit: cents };
    if (form.shared) {
      const mine = parseAmount(form.myShare);
      if (mine === null || mine <= 0 || mine > cents) return setError('Моя частка має бути від 1 до загальної суми.');
      budget.myShare = mine;
    }
    dispatch({ type: 'budget/set', budget });
    setForm(null);
  }

  return (
    <>
      {form ? (
        <form className="card form" onSubmit={submit}>
          <h2>{form.editing ? 'Змінити ліміт' : 'Новий бюджет'}</h2>
          <div className="grid">
            <label>
              Категорія
              {form.editing ? (
                <select value={form.categoryId} disabled>
                  {free.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <CategorySelect
                  kind="expense"
                  empty={null}
                  value={form.categoryId}
                  only={(id) => !data.budgets.some((b) => b.categoryId === id)}
                  onChange={(id) => setForm({ ...form, categoryId: id })}
                />
              )}
            </label>
            <label className="check wide inline-check">
              <input type="checkbox" checked={form.shared} onChange={(e) => setForm({ ...form, shared: e.target.checked })} />
              Спільний бюджет (напр. скидаємось удвох)
            </label>
            <label>
              {form.shared ? 'Загальний бюджет на місяць, ₴' : 'Ліміт на місяць, ₴'}
              <input
                inputMode="decimal"
                autoFocus
                value={form.limit}
                onChange={(e) => setForm({ ...form, limit: e.target.value })}
                placeholder="0"
              />
            </label>
            {form.shared && (
              <label>
                Моя частка, ₴
                <input inputMode="decimal" value={form.myShare} onChange={(e) => setForm({ ...form, myShare: e.target.value })} placeholder="напр. 8000" />
              </label>
            )}
          </div>
          {form.shared && (
            <p className="muted small">
              Перевитрата рахується від загальної суми. Витрати зі спільної банки відносьте до цієї категорії.
            </p>
          )}
          {error && <p className="error">{error}</p>}
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => setForm(null)}>
              Скасувати
            </button>
            <button type="submit" className="btn">
              Зберегти
            </button>
          </div>
        </form>
      ) : (
        free.length > 0 && <PrimaryAction label="Новий бюджет" onClick={openNew} />
      )}

      {progress.length === 0 && !form && (
        <Empty>Бюджетів ще немає. Задайте місячний ліміт на категорію, щоб бачити, скільки лишилось.</Empty>
      )}
      <div className="budget-list">
        {progress.map((p) => (
          <BudgetCard
            key={p.budget.categoryId}
            progress={p}
            onEdit={() => {
              setError('');
              setForm({
                categoryId: p.budget.categoryId,
                limit: centsToInput(p.budget.limit),
                editing: true,
                shared: p.budget.myShare !== undefined,
                myShare: p.budget.myShare !== undefined ? centsToInput(p.budget.myShare) : '',
              });
            }}
            onDelete={() => {
              if (confirm(`Видалити бюджет «${p.category?.name ?? ''}»?`))
                dispatch({ type: 'budget/delete', categoryId: p.budget.categoryId });
            }}
          />
        ))}
      </div>
      {progress.length > 0 && (
        <p className="muted small center">Ліміт діє щомісяця. Враховуються витрати з гривневих рахунків.</p>
      )}
    </>
  );
}
