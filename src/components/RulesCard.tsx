import { Trash2, Wand2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { newId } from '../lib/finance';
import { merchantOf, rulesPreview } from '../lib/rules';
import type { CategoryRule } from '../lib/types';

/** Найчастіші описи операцій без категорії — підказки для нових правил. */
function uncategorized(transactions: ReturnType<typeof useFinance>['data']['transactions']) {
  const counts = new Map<string, { name: string; type: 'income' | 'expense'; n: number }>();
  for (const t of transactions) {
    if (t.type === 'transfer' || t.categoryId) continue;
    const name = merchantOf(t.note);
    if (name.length < 3) continue;
    const key = `${t.type}:${name.toLowerCase()}`;
    const c = counts.get(key) ?? { name, type: t.type, n: 0 };
    c.n++;
    counts.set(key, c);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 6);
}

export function RulesCard() {
  const { data, dispatch } = useFinance();
  const rules = data.rules ?? [];
  const [match, setMatch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [notice, setNotice] = useState('');
  const pending = rulesPreview(data);
  const hints = uncategorized(data.transactions);
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? '?';

  function add(rule: CategoryRule) {
    dispatch({ type: 'rule/upsert', rule });
    dispatch({ type: 'rules/apply' });
    setNotice(`Правило «${rule.match}» → ${catName(rule.categoryId)} додано і застосовано.`);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (match.trim().length < 2 || !categoryId) return;
    const same = rules.find((r) => r.match.toLowerCase() === match.trim().toLowerCase());
    add({ id: same?.id ?? newId(), match: match.trim(), categoryId });
    setMatch('');
  }

  const options = (kind?: 'income' | 'expense') =>
    data.categories
      .filter((c) => !kind || c.kind === kind)
      .map((c) => (
        <option key={c.id} value={c.id}>
          {c.kind === 'income' ? '↑ ' : ''}
          {c.name}
        </option>
      ));

  return (
    <section className="card rules">
      <h2>Правила автокатегорій</h2>
      <p className="muted small">
        Якщо опис операції містить слово з правила, категорія ставиться сама — і для нових операцій з Monobank, і для імпорту.
      </p>
      <form className="rule-form" onSubmit={submit}>
        <input value={match} onChange={(e) => setMatch(e.target.value)} placeholder="Слово в описі, напр. Сільпо" aria-label="Опис містить" />
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Категорія">
          <option value="">Категорія…</option>
          {options()}
        </select>
        <button className="btn sm" type="submit" disabled={match.trim().length < 2 || !categoryId}>
          Додати
        </button>
      </form>
      {notice && <p className="muted small">{notice}</p>}
      {rules.length > 0 && (
        <ul className="rows rule-list">
          {rules.map((r) => (
            <li key={r.id}>
              <span className="grow">
                «{r.match}» <span className="muted">→</span> {catName(r.categoryId)}
              </span>
              <button className="icon-btn sm danger" aria-label={`Видалити правило ${r.match}`} onClick={() => dispatch({ type: 'rule/delete', id: r.id })}>
                <Trash2 />
              </button>
            </li>
          ))}
        </ul>
      )}
      {pending.length > 0 && (
        <button className="btn outline" onClick={() => dispatch({ type: 'rules/apply' })}>
          <Wand2 aria-hidden /> Застосувати до наявних ({pending.length})
        </button>
      )}
      {hints.length > 0 && (
        <>
          <h3 className="rules-sub">Часто без категорії</h3>
          <ul className="rows rule-hints">
            {hints.map((h) => (
              <li key={`${h.type}:${h.name}`}>
                <span className="grow">
                  {h.name} <span className="muted small">×{h.n}</span>
                </span>
                <select
                  value=""
                  aria-label={`Категорія для ${h.name}`}
                  onChange={(e) => e.target.value && add({ id: newId(), match: h.name, categoryId: e.target.value })}
                >
                  <option value="">Обрати…</option>
                  {options(h.type)}
                </select>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
