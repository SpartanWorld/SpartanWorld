import { useFinance } from '../lib/context';
import { formatMoney, type Period } from '../lib/finance';
import { tagTotals } from '../lib/tags';

const whole = (c: number) => Math.round(c / 100) * 100;

export function TagsCard({ period }: { period: Period }) {
  const { data } = useFinance();
  const tags = tagTotals(data, period);
  if (tags.length === 0) return null;
  return (
    <section className="card">
      <h2>За тегами</h2>
      <ul className="rows">
        {tags.map((t) => (
          <li key={t.tag}>
            <span className="grow">
              #{t.tag} <span className="muted small">×{t.count}</span>
            </span>
            {t.income > 0 && <span className="amount income small">+{formatMoney(whole(t.income))}</span>}
            {t.expense > 0 && <strong className="amount expense">−{formatMoney(whole(t.expense))}</strong>}
          </li>
        ))}
      </ul>
    </section>
  );
}
