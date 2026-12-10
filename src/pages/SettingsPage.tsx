import { ChevronDown, ChevronRight, CircleCheck, Download, FileText, RotateCcw, Sparkles, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { InstallCard } from '../components/InstallCard';
import { MonoCard } from '../components/MonoCard';
import { SyncCard } from '../components/SyncCard';
import { PageHeader } from '../components/ui';
import { buildImport, parseCsv } from '../lib/csvImport';
import { useFinance } from '../lib/context';
import { newId, todayISO } from '../lib/finance';
import { fetchNbuRates } from '../lib/rates';
import { createInitialData, isFinanceData } from '../lib/store';
import { DuplicatesCard } from '../components/DuplicatesCard';
import { isMergeFile } from '../lib/mergeImport';
import { markForceSync } from '../lib/sync/useSync';

/** 1 транзакція, 2 транзакції, 5 транзакцій */
export function txCount(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? 'транзакція' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'транзакції' : 'транзакцій';
  return `${n} ${word}`;
}

interface ImportStats {
  added: number;
  categorized: number;
  duplicates: number;
  invalid: number;
}

function ImportSection() {
  const { data, dispatch } = useFinance();
  const accounts = data.accounts.filter((a) => !a.archived);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [showHelp, setShowHelp] = useState(false);
  const [stats, setStats] = useState<ImportStats | null>(null);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function importFile(file: File) {
    setError('');
    const target = accountId || accounts[0]?.id;
    if (!target) return setError('Спершу створіть рахунок.');
    const result = buildImport(parseCsv(await file.text()), target, data.categories, data.transactions, newId);
    if (!result) {
      setStats(null);
      return setError('Не знайшов колонок з датою та сумою. Потрібен CSV з виписки Monobank або файл з колонками «Дата» і «Сума».');
    }
    if (result.transactions.length) dispatch({ type: 'transactions/import', transactions: result.transactions });
    setStats({
      added: result.transactions.length,
      categorized: result.transactions.filter((t) => t.categoryId).length,
      duplicates: result.duplicates,
      invalid: result.invalid,
    });
  }

  return (
    <section className="card panel">
      <button className="list-row" onClick={() => setShowHelp(!showHelp)} aria-expanded={showHelp}>
        <span className="row-icon">
          <FileText aria-hidden />
        </span>
        <span className="grow">Імпорт CSV-виписки</span>
        {showHelp ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
      </button>
      {showHelp && (
        <p className="muted small help">
          У застосунку Monobank: картка → Виписка → оберіть період → CSV. Підійде й інший CSV з колонками «Дата», «Сума» та
          «Опис». Витрати отримують категорію за MCC-кодом магазину, повторний імпорт не створює дублікатів.
        </p>
      )}
      <label className="list-row">
        <span className="row-icon">
          <FileText aria-hidden />
        </span>
        <span className="grow nowrap">На рахунок</span>
        <select className="inline-select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
      </label>
      <button className="list-row" onClick={() => fileRef.current?.click()}>
        <span className="row-icon">
          <Upload aria-hidden />
        </span>
        <span className="grow">Обрати CSV</span>
        <ChevronRight aria-hidden />
      </button>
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
      {error && <p className="error">{error}</p>}
      {stats && (
        <div className="import-stats" data-testid="import-stats">
          <div>
            <CircleCheck aria-hidden />
            <span className="grow">Додано</span>
            <span>{txCount(stats.added)}</span>
          </div>
          <div>
            <Sparkles aria-hidden />
            <span className="grow">Автокатегорії</span>
            <span>{txCount(stats.categorized)}</span>
          </div>
          <div>
            <CircleCheck aria-hidden />
            <span className="grow">Дублікати пропущено</span>
            <span>{txCount(stats.duplicates)}</span>
          </div>
          {stats.invalid > 0 && (
            <div>
              <CircleCheck aria-hidden />
              <span className="grow">Не розпізнано рядків</span>
              <span>{stats.invalid}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function RatesSection() {
  const { data, dispatch } = useFinance();
  const [mode, setMode] = useState<'auto' | 'manual'>(data.rates?.source === 'manual' ? 'manual' : 'auto');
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
      setStatus(`Курс НБУ на ${rates.date}.`);
    } catch {
      setStatus('Не вдалося завантажити курси НБУ. Перейдіть у режим «Вручну».');
    }
  }

  function saveManual() {
    const u = Number(usd.replace(',', '.'));
    const e = Number(eur.replace(',', '.'));
    if (!(u > 0) || !(e > 0)) return setStatus('Вкажіть обидва курси більші за нуль.');
    dispatch({ type: 'rates/set', rates: { USD: u, EUR: e, date: todayISO(), source: 'manual' } });
    setStatus('Курси збережено.');
  }

  const fmt = (v: number | undefined) =>
    v ? `${v.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴` : '—';

  return (
    <section className="card panel">
      <h2>Курси НБУ</h2>
      <div className="toggle" role="radiogroup" aria-label="Режим курсів">
        <button role="radio" aria-checked={mode === 'auto'} className={mode === 'auto' ? 'on' : ''} onClick={() => {
          setMode('auto');
          void refresh();
        }}>
          Автоматично
        </button>
        <button
          role="radio"
          aria-checked={mode === 'manual'}
          className={mode === 'manual' ? 'on' : ''}
          onClick={() => {
            setMode('manual');
            setStatus('Введіть курси: вони збережуться, коли вийдете з поля.');
          }}
        >
          Вручну
        </button>
      </div>
      {(['USD', 'EUR'] as const).map((cc) => (
        <div className="list-row static" key={cc}>
          <span className="cur-badge" aria-hidden>
            {cc === 'USD' ? '$' : '€'}
          </span>
          <span className="grow">{cc}</span>
          {mode === 'manual' ? (
            <input
              className="rate-input"
              inputMode="decimal"
              aria-label={`Курс ${cc}`}
              value={cc === 'USD' ? usd : eur}
              onChange={(e) => (cc === 'USD' ? setUsd : setEur)(e.target.value)}
              onBlur={() => saveManual()}
            />
          ) : (
            <strong>{fmt(data.rates?.[cc])}</strong>
          )}
        </div>
      ))}
      <p className="muted small">
        {status ||
          (data.rates
            ? `${mode === 'auto' ? 'Курс НБУ' : 'Введено вручну'} на ${data.rates.date}. ${mode === 'auto' ? 'Оновлюється раз на день.' : ''}`
            : 'Курси ще не завантажені.')}
      </p>
    </section>
  );
}

function BackupSection() {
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
      if (isMergeFile(parsed)) {
        const n = parsed.transactions?.length ?? 0;
        const inflows = parsed.inflows?.length ?? 0;
        const what = [n || !inflows ? txCount(n) : '', inflows ? `${inflows} надходжень` : ''].filter(Boolean).join(' і ');
        if (confirm(`Додати ${what} з «${parsed.source ?? file.name}» до ваших даних? Нічого не буде замінено.`)) {
          dispatch({ type: 'data/merge', file: parsed });
          setMessage(`Готово: дані з «${parsed.source ?? file.name}» додано.`);
        }
        return;
      }
      if (!isFinanceData(parsed)) throw new Error('bad format');
      if (confirm('Замінити всі поточні дані даними з файлу?')) {
        markForceSync();
        dispatch({ type: 'replace', data: parsed });
        setMessage('Дані відновлено.');
      }
    } catch {
      setMessage('Не вдалося прочитати файл: це не резервна копія цього застосунку.');
    }
  }

  return (
    <section className="card panel">
      <h2>Резервна копія</h2>
      <p className="muted small">
        Файл-копія всіх даних на випадок, якщо захочете зберегти їх окремо. Рахунків: {data.accounts.length}, категорій: {data.categories.length},
        транзакцій: {data.transactions.length}.
      </p>
      <button className="btn outline wide" onClick={exportJson}>
        <Download aria-hidden /> Експорт JSON
      </button>
      <button className="btn outline wide" onClick={() => fileRef.current?.click()}>
        <Upload aria-hidden /> Відновити або додати з файлу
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
      <button
        className="btn text danger"
        onClick={() => {
          if (confirm('Видалити ВСІ дані? Цю дію не можна скасувати.')) {
            markForceSync();
            dispatch({ type: 'replace', data: createInitialData() });
            setMessage('Дані скинуто.');
          }
        }}
      >
        <RotateCcw aria-hidden size={16} /> Скинути все
      </button>
      {message && <p className="small">{message}</p>}
    </section>
  );
}

export function SettingsPage() {
  return (
    <div className="stack">
      <PageHeader title="Дані" />
      <SyncCard />
      <MonoCard />
      <DuplicatesCard />
      <ImportSection />
      <RatesSection />
      <BackupSection />
      <InstallCard />
    </div>
  );
}
