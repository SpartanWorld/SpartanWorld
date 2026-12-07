import { useRef, useState } from 'react';
import { buildImport, parseCsv } from '../lib/csvImport';
import { useFinance } from '../lib/context';
import { newId, todayISO } from '../lib/finance';
import { fetchNbuRates } from '../lib/rates';
import { createInitialData, isFinanceData } from '../lib/store';

function RatesSection() {
  const { data, dispatch } = useFinance();
  const [usd, setUsd] = useState(data.rates ? String(data.rates.USD) : '');
  const [eur, setEur] = useState(data.rates ? String(data.rates.EUR) : '');
  const [status, setStatus] = useState('');

  async function refresh() {
    setStatus('Завантажую курси НБУ…');
    try {
      const rates = await fetchNbuRates();
      dispatch({ type: 'rates/set', rates });
      setUsd(String(rates.USD));
      setEur(String(rates.EUR));
      setStatus(`Оновлено: курс НБУ на ${rates.date}.`);
    } catch {
      setStatus('Не вдалося завантажити курси НБУ. Можна ввести їх вручну.');
    }
  }

  function saveManual() {
    const u = Number(usd.replace(',', '.'));
    const e = Number(eur.replace(',', '.'));
    if (!(u > 0) || !(e > 0)) return setStatus('Вкажіть обидва курси більші за нуль.');
    dispatch({ type: 'rates/set', rates: { USD: u, EUR: e, date: todayISO(), source: 'manual' } });
    setStatus('Курси збережено. Автооновлення вимкнено, доки не натиснете «Оновити з НБУ».');
  }

  return (
    <section className="card">
      <h2>Курси валют</h2>
      <p className="muted small">
        Потрібні, щоб показувати загальний баланс у гривні.{' '}
        {data.rates
          ? `Зараз: ${data.rates.source === 'nbu' ? 'НБУ' : 'введені вручну'}, ${data.rates.date}.`
          : 'Ще не завантажені.'}
      </p>
      <div className="rates">
        <label>
          1 USD, грн
          <input inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value)} />
        </label>
        <label>
          1 EUR, грн
          <input inputMode="decimal" value={eur} onChange={(e) => setEur(e.target.value)} />
        </label>
      </div>
      <div className="actions left">
        <button onClick={() => void refresh()}>Оновити з НБУ</button>
        <button className="secondary" onClick={saveManual}>
          Зберегти вручну
        </button>
      </div>
      {status && <p className="small">{status}</p>}
    </section>
  );
}

function ImportSection() {
  const { data, dispatch } = useFinance();
  const accounts = data.accounts.filter((a) => !a.archived);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [status, setStatus] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function importFile(file: File) {
    const target = accountId || accounts[0]?.id;
    if (!target) return setStatus('Спершу створіть рахунок.');
    const result = buildImport(parseCsv(await file.text()), target, data.categories, data.transactions, newId);
    if (!result) {
      return setStatus(
        'Не знайшов колонок з датою та сумою. Потрібен CSV з виписки Monobank або файл з колонками «Дата» і «Сума».',
      );
    }
    if (result.transactions.length > 0)
      dispatch({ type: 'transactions/import', transactions: result.transactions });
    const parts = [`Додано операцій: ${result.transactions.length}`];
    if (result.duplicates) parts.push(`пропущено дублікатів: ${result.duplicates}`);
    if (result.invalid) parts.push(`не розпізнано рядків: ${result.invalid}`);
    setStatus(parts.join(', ') + '.');
  }

  return (
    <section className="card form">
      <h2>Імпорт виписки (CSV)</h2>
      <p className="muted small">
        У застосунку Monobank: картка → Виписка → обрати період → CSV. Підійде й інший CSV з колонками
        «Дата», «Сума» та (необовʼязково) «Опис». Витрати отримають категорію за MCC-кодом, решту можна
        поправити вручну. Повторний імпорт того самого файлу не створює дублікатів.
      </p>
      <div className="grid">
        <label>
          На рахунок
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="actions left">
        <button onClick={() => fileRef.current?.click()}>Обрати CSV-файл</button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          data-testid="csv-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
            e.target.value = '';
          }}
        />
      </div>
      {status && <p className="small">{status}</p>}
    </section>
  );
}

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
      <ImportSection />
      <RatesSection />
      <section className="card">
        <h2>Резервна копія</h2>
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
