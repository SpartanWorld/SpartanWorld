import { EyeOff } from 'lucide-react';
import { useState } from 'react';
import { useFinance } from '../lib/context';
import { formatMoney, todayISO } from '../lib/finance';
import { CategoryIcon } from '../lib/icons';
import { findSubscriptions } from '../lib/subscriptions';
import type { CurrencyCode } from '../lib/types';

const HIDDEN = 'finance-app:hidden-subs';
const readHidden = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN) ?? '[]');
  } catch {
    return [];
  }
};
const short = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

export function SubscriptionsCard() {
  const { data } = useFinance();
  const [hidden, setHidden] = useState(readHidden);
  const subs = findSubscriptions(data, todayISO()).filter((s) => !hidden.includes(s.key));
  if (subs.length === 0) return null;
  const monthly = subs.reduce((s, x) => s + (x.yearlyUAH / 12), 0);

  function hide(key: string) {
    const next = [...hidden, key];
    localStorage.setItem(HIDDEN, JSON.stringify(next));
    setHidden(next);
  }

  return (
    <section className="card subs">
      <h2>Знайдені підписки</h2>
      <p className="muted small">
        Регулярні списання з ваших виписок: ≈ {formatMoney(Math.round(monthly / 100) * 100)} на місяць, {formatMoney(Math.round((monthly * 12) / 100) * 100)} на рік.
      </p>
      <ul className="rows">
        {subs.map((s) => (
          <li key={s.key}>
            <CategoryIcon category={data.categories.find((c) => c.id === s.categoryId)} size="sm" />
            <div className="grow min0">
              <div className="tx-title ellipsis">{s.name}</div>
              <div className="muted small">
                {s.period === 'month' ? 'щомісяця' : 'щороку'} · наступне ≈ {short(s.next)}
              </div>
            </div>
            <strong className="amount expense">{formatMoney(s.amount, s.currency as CurrencyCode)}</strong>
            <button className="icon-btn sm" aria-label={`Це не підписка: ${s.name}`} title="Це не підписка" onClick={() => hide(s.key)}>
              <EyeOff />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
