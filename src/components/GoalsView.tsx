import { Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { centsToInput, formatMoney, newId, parseAmount, todayISO } from '../lib/finance';
import { goalProgress } from '../lib/goals';
import { CATEGORY_ICONS, CategoryIcon } from '../lib/icons';
import type { Goal } from '../lib/types';
import { Empty, PrimaryAction, ProgressBar } from './ui';

const GOAL_ICONS = ['piggy', 'travel', 'car', 'home', 'education', 'gift', 'phone', 'health', 'kids', 'invest'];
const GOAL_COLORS = ['#2f5d3a', '#4f7b8a', '#d4a84f', '#c98b6b', '#7c6a9a', '#6b8f5e'];

function GoalForm({ initial, onDone }: { initial?: Goal; onDone: () => void }) {
  const { dispatch } = useFinance();
  const [name, setName] = useState(initial?.name ?? '');
  const [target, setTarget] = useState(initial ? centsToInput(initial.target) : '');
  const [saved, setSaved] = useState(initial ? centsToInput(initial.saved) : '0');
  const [deadline, setDeadline] = useState(initial?.deadline ?? '');
  const [icon, setIcon] = useState(initial?.icon ?? 'piggy');
  const [color, setColor] = useState(initial?.color ?? GOAL_COLORS[0]);
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = parseAmount(target);
    const s = parseAmount(saved || '0');
    if (!name.trim()) return setError('Вкажіть назву цілі.');
    if (t === null || t <= 0) return setError('Вкажіть суму цілі.');
    if (s === null) return setError('Некоректна вже відкладена сума.');
    const goal: Goal = { id: initial?.id ?? newId(), name: name.trim(), target: t, saved: s, icon, color };
    if (deadline) goal.deadline = deadline;
    dispatch({ type: 'goal/upsert', goal });
    onDone();
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{initial ? 'Редагувати ціль' : 'Нова ціль'}</h2>
      <div className="grid">
        <label>
          Назва
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="напр. Відпустка, Подушка безпеки" />
        </label>
        <label>
          Потрібно, ₴
          <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="0" />
        </label>
        <label>
          Вже відкладено, ₴
          <input inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} />
        </label>
        <label>
          До (необовʼязково)
          <input type="month" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
      </div>
      <div className="field-label">Іконка та колір</div>
      <div className="icon-grid">
        {GOAL_ICONS.map((key) => {
          const Icon = CATEGORY_ICONS[key];
          return (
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
          );
        })}
      </div>
      <div className="swatches" style={{ marginTop: 10 }}>
        {GOAL_COLORS.map((c) => (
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
      </div>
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

/** "2027-06" -> "червня 2027" */
function untilMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  const genitive = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(new Date(y, m - 1, 1));
  return `${genitive.replace(/^\d+\s*/, '')} ${y}`;
}

function GoalCard({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  const { dispatch } = useFinance();
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState('');
  const p = goalProgress(goal, todayISO());

  function contribute(sign: 1 | -1) {
    const cents = parseAmount(amount);
    if (cents === null || cents <= 0) return;
    dispatch({ type: 'goal/contribute', id: goal.id, amount: sign * cents });
    setAmount('');
    setAdding(false);
  }

  return (
    <article className={p.done ? 'budget-card goal done' : 'budget-card goal'}>
      <CategoryIcon category={{ name: goal.name, icon: goal.icon, color: goal.color }} size="lg" />
      <div className="budget-body">
        <div className="budget-top">
          <h3>
            {goal.name}
            {goal.monoJarId && <span className="mono-tag">банка mono</span>}
          </h3>
          <div className="budget-amount">
            {formatMoney(goal.saved).replace(/\s?₴$/, '')} <span className="muted">/ {formatMoney(goal.target)}</span>
          </div>
        </div>
        <div className="budget-bar">
          <ProgressBar ratio={p.ratio} tone="ok" />
          <span className="pct">{Math.min(999, Math.round(p.ratio * 100))} %</span>
        </div>
        <div className="budget-foot">
          <span className={p.done ? 'positive' : 'muted'}>
            {p.done
              ? 'Ціль досягнута!'
              : p.perMonth !== null
                ? `Відкладайте ${formatMoney(p.perMonth)}/міс до ${untilMonth(goal.deadline!)}`
                : `Лишилось ${formatMoney(p.remaining)}`}
          </span>
          <span className="row-actions">
            {!goal.monoJarId && (
              <button className="icon-btn sm" aria-label="Поповнити" onClick={() => setAdding(!adding)}>
                <Plus />
              </button>
            )}
            <button className="icon-btn sm" aria-label="Змінити" onClick={onEdit}>
              <Pencil />
            </button>
            <button
              className="icon-btn sm danger"
              aria-label="Видалити"
              onClick={() => confirm(`Видалити ціль «${goal.name}»?`) && dispatch({ type: 'goal/delete', id: goal.id })}
            >
              <Trash2 />
            </button>
          </span>
        </div>
        {adding && (
          <form
            className="contribute"
            onSubmit={(e) => {
              e.preventDefault();
              contribute(1);
            }}
          >
            <input
              autoFocus
              inputMode="decimal"
              placeholder="Сума, ₴"
              aria-label="Сума поповнення"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <button type="submit" className="btn">
              Відкласти
            </button>
            <button type="button" className="btn ghost" onClick={() => contribute(-1)}>
              Зняти
            </button>
          </form>
        )}
      </div>
    </article>
  );
}

export function GoalsView() {
  const { data } = useFinance();
  const [editing, setEditing] = useState<Goal | 'new' | null>(null);
  const goals = data.goals ?? [];
  const totalSaved = goals.reduce((s, g) => s + g.saved, 0);
  const totalTarget = goals.reduce((s, g) => s + g.target, 0);

  return (
    <>
      {editing ? (
        <GoalForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      ) : (
        <PrimaryAction label="Нова ціль" onClick={() => setEditing('new')} />
      )}
      {goals.length > 0 && (
        <div className="card goal-summary">
          <span className="cat-icon md neutral">
            <PiggyBank aria-hidden />
          </span>
          <div className="grow">
            <div className="muted small">Відкладено на всі цілі</div>
            <strong>
              {formatMoney(totalSaved)} <span className="muted">з {formatMoney(totalTarget)}</span>
            </strong>
          </div>
        </div>
      )}
      {goals.length === 0 && !editing && (
        <Empty>Поставте ціль (відпустка, техніка, подушка безпеки), і застосунок порахує, скільки відкладати щомісяця.</Empty>
      )}
      <div className="budget-list">
        {goals.map((g) => (
          <GoalCard key={g.id} goal={g} onEdit={() => setEditing(g)} />
        ))}
      </div>
    </>
  );
}
