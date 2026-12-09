import { Pencil } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { incomeByClient } from '../lib/clients';
import { useFinance } from '../lib/context';
import { formatMoney, newId, type Period } from '../lib/finance';

const whole = (c: number) => Math.round(c / 100) * 100;

export function ClientsCard({ period }: { period: Period }) {
  const { data, dispatch } = useFinance();
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const clients = incomeByClient(data, period);
  if (clients.length === 0) return null;
  const total = clients.reduce((s, c) => s + c.total, 0);
  const shown = all ? clients : clients.slice(0, 8);

  function rename(e: FormEvent, names: string[]) {
    e.preventDefault();
    const client = name.trim();
    if (!client) return;
    for (const match of names) {
      const same = (data.clients ?? []).find((a) => a.match.toLowerCase() === match.toLowerCase());
      dispatch({ type: 'client/upsert', alias: { id: same?.id ?? newId(), match, client } });
    }
    setEditing(null);
  }

  return (
    <section className="card clients">
      <h2>Доходи по клієнтах</h2>
      <p className="muted small">Разом {formatMoney(whole(total))} від {clients.length} клієнтів. Щоб обʼєднати назви одного клієнта, перейменуйте їх однаково.</p>
      <ul className="rows">
        {shown.map((c) => (
          <li key={c.client} className="client-row">
            <div className="grow min0">
              <div className="client-top">
                <span className="ellipsis">{c.client}</span>
                <strong className="amount">{formatMoney(whole(c.total))}</strong>
              </div>
              <div className="client-bar">
                <span style={{ width: `${Math.max(2, (c.total / clients[0].total) * 100)}%` }} />
              </div>
              <div className="muted small">
                {Math.round((c.total / total) * 100)} % · {c.count} {c.count === 1 ? 'оплата' : c.count < 5 ? 'оплати' : 'оплат'} · остання{' '}
                {c.last.slice(8, 10)}.{c.last.slice(5, 7)}
              </div>
              {editing === c.client && (
                <form className="client-form" onSubmit={(e) => rename(e, c.names)}>
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Назва клієнта" />
                  <button className="btn sm" type="submit">
                    Зберегти
                  </button>
                  {c.names.length > 1 && <span className="muted small">Назви з виписки: {c.names.join(', ')}</span>}
                </form>
              )}
            </div>
            <button
              className="icon-btn sm"
              aria-label={`Перейменувати ${c.client}`}
              onClick={() => {
                setEditing(editing === c.client ? null : c.client);
                setName(c.client);
              }}
            >
              <Pencil />
            </button>
          </li>
        ))}
      </ul>
      {clients.length > 8 && (
        <button className="link-btn" onClick={() => setAll(!all)}>
          {all ? 'Згорнути' : `Показати всіх (${clients.length})`}
        </button>
      )}
    </section>
  );
}
