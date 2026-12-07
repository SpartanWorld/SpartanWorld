import { useRef, useState } from 'react';
import { useFinance } from '../lib/context';
import { todayISO } from '../lib/finance';
import { createInitialData, isFinanceData } from '../lib/store';

export function SettingsPage() {
  const { data, dispatch } = useFinance();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');

  function exportJson() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finance-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importJson(file: File) {
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isFinanceData(parsed)) throw new Error('bad format');
      if (confirm('Замінити всі поточні дані даними з файлу?')) {
        dispatch({ type: 'replace', data: parsed });
        setMessage('Дані імпортовано.');
      }
    } catch {
      setMessage('Не вдалося прочитати файл: це не резервна копія цього застосунку.');
    }
  }

  function reset() {
    if (confirm('Видалити ВСІ дані? Цю дію не можна скасувати.')) {
      dispatch({ type: 'replace', data: createInitialData() });
      setMessage('Дані скинуто.');
    }
  }

  return (
    <div className="stack">
      <section className="card">
        <h2>Ваші дані</h2>
        <p className="muted">
          Усі дані зберігаються лише в цьому браузері (localStorage) і нікуди не надсилаються. Робіть
          резервну копію, щоб не втратити їх при очищенні браузера або перенести на інший пристрій.
        </p>
        <p className="muted small">
          Рахунків: {data.accounts.length} · Категорій: {data.categories.length} · Операцій:{' '}
          {data.transactions.length}
        </p>
        <div className="actions left">
          <button onClick={exportJson}>Експорт у JSON</button>
          <button className="secondary" onClick={() => fileRef.current?.click()}>
            Імпорт з JSON
          </button>
          <button className="secondary danger" onClick={reset}>
            Скинути все
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importJson(f);
              e.target.value = '';
            }}
          />
        </div>
        {message && <p>{message}</p>}
      </section>
    </div>
  );
}
