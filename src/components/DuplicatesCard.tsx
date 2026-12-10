import { ArrowRightLeft, CopyX, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFinance } from '../lib/context';
import { fixSuspect, findSuspects, type Suspect } from '../lib/duplicates';
import { formatMoney } from '../lib/finance';

const ddmm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}`;

/** Перевірка задвоєнь: однакові операції з різних джерел і неспарені перекази між своїми рахунками. */
export function DuplicatesCard() {
  const { data, dispatch } = useFinance();
  const [open, setOpen] = useState(false);
  const suspects = useMemo(() => findSuspects(data), [data]);
  const name = (id: string) => data.accounts.find((a) => a.id === id)?.name ?? '?';
  const cur = (id: string) => data.accounts.find((a) => a.id === id)?.currency ?? 'UAH';

  function fix(list: Suspect[]) {
    const upsert = [];
    const remove = [];
    for (const s of list) {
      const r = fixSuspect(s);
      upsert.push(...r.upsert);
      remove.push(...r.remove);
    }
    dispatch({ type: 'transactions/fix', upsert, remove });
  }

  const copies = suspects.filter((s) => s.kind === 'copy').length;
  const transfers = suspects.length - copies;

  return (
    <section className="card dup-card">
      <h2>Перевірка задвоєнь</h2>
      {suspects.length === 0 ? (
        <p className="muted">
          <ShieldCheck size={16} aria-hidden /> Задвоєних операцій не знайдено.
        </p>
      ) : (
        <>
          <ul className="dup-summary">
            {copies > 0 && (
              <li>
                Копії однієї операції: <strong>{copies}</strong>
              </li>
            )}
            {transfers > 0 && (
              <li>
                Перекази між своїми рахунками, що рахуються як дохід і витрата: <strong>{transfers}</strong>
              </li>
            )}
          </ul>
          <div className="actions-row">
            <button className="btn" onClick={() => confirm(`Виправити всі ${suspects.length}? Копії буде видалено, пари стануть переказами.`) && fix(suspects)}>
              Виправити все ({suspects.length})
            </button>
            <button className="btn outline" onClick={() => setOpen(!open)}>
              {open ? 'Сховати список' : 'Показати список'}
            </button>
          </div>
          {open && (
            <ul className="dup-list">
              {suspects.slice(0, 100).map((s) => (
                <li key={`${s.a.id}|${s.b.id}`}>
                  <div className="dup-head">
                    <span className={`dup-kind ${s.kind}`}>{s.kind === 'copy' ? 'Копія' : 'Переказ?'}</span>
                    <strong>{formatMoney(s.a.amount, cur(s.a.accountId))}</strong>
                    <button className="btn sm outline" onClick={() => fix([s])}>
                      {s.kind === 'copy' ? (
                        <>
                          <CopyX size={14} aria-hidden /> Прибрати копію
                        </>
                      ) : (
                        <>
                          <ArrowRightLeft size={14} aria-hidden /> Зробити переказом
                        </>
                      )}
                    </button>
                  </div>
                  {[s.a, s.b].map((t, i) => (
                    <div key={t.id} className={`dup-row${s.kind === 'copy' && i === 1 ? ' drop' : ''}`}>
                      <span className="muted">{ddmm(t.date)}</span>
                      <span>{t.type === 'income' ? '+' : '−'}</span>
                      <span className="ellipsis">{name(t.accountId)}</span>
                      <span className="ellipsis muted">{t.note || 'Без опису'}</span>
                      <span className="muted small">{t.importKey?.startsWith('mono:') ? 'банк' : 'вручну/таблиця'}</span>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
