import { ChartPie, Repeat, Upload, WifiOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { createDemoData } from '../lib/demo';
import { parseAmount } from '../lib/finance';

const FEATURES = [
  { icon: Upload, text: 'Імпорт виписки Monobank з автокатегоріями' },
  { icon: ChartPie, text: 'Бюджети, цілі та звіт за місяць' },
  { icon: Repeat, text: 'Регулярні платежі записуються самі' },
  { icon: WifiOff, text: 'Дані лише на вашому пристрої, працює офлайн' },
];

/** Привітальний екран першого запуску. */
export function Welcome() {
  const { data, dispatch } = useFinance();
  const accounts = data.accounts.filter((a) => !a.archived);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  function start(e: FormEvent) {
    e.preventDefault();
    const balances: Record<string, number> = {};
    for (const a of accounts) {
      const raw = (values[a.id] ?? '').trim();
      if (!raw) continue;
      const cents = parseAmount(raw);
      if (cents === null) return setError(`Некоректна сума для «${a.name}».`);
      balances[a.id] = cents;
    }
    dispatch({ type: 'onboarding/finish', balances });
  }

  return (
    <div className="welcome">
      <div className="welcome-inner">
        <div className="logo light">dh.</div>
        <h1>Вітаємо у dh.</h1>
        <p className="welcome-lead">Простий облік особистих фінансів українською.</p>
        <ul className="welcome-features">
          {FEATURES.map((f) => (
            <li key={f.text}>
              <f.icon aria-hidden />
              {f.text}
            </li>
          ))}
        </ul>

        <form className="welcome-card" onSubmit={start}>
          <h2>Скільки грошей у вас зараз?</h2>
          <p className="small">Можна пропустити й вказати пізніше в розділі «Рахунки».</p>
          {accounts.map((a) => (
            <label key={a.id}>
              <span>{a.name}</span>
              <input
                inputMode="decimal"
                placeholder="0 ₴"
                value={values[a.id] ?? ''}
                onChange={(e) => setValues({ ...values, [a.id]: e.target.value })}
              />
            </label>
          ))}
          {error && <p className="error">{error}</p>}
          <button type="submit" className="btn wide light">
            Почати
          </button>
        </form>
        <button className="btn text light-text" onClick={() => dispatch({ type: 'replace', data: createDemoData() })}>
          Спершу подивитись на демо-даних
        </button>
      </div>
    </div>
  );
}
