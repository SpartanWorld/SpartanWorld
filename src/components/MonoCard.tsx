import { ChevronDown, ChevronRight, ExternalLink, KeyRound, LogOut, RefreshCw, Settings2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { formatMoney } from '../lib/finance';
import { fetchClientInfo, type MonoClientInfo } from '../lib/monobank/api';
import { currencyFor, localIdFor, monoAccountName, ownBalance } from '../lib/monobank/importer';
import {
  connectMono,
  disconnectMono,
  linkMono,
  runMono,
  useMonoState,
  type LinkChoice,
} from '../lib/monobank/useMono';
import { ago } from './SyncCard';

function useCountdown(until?: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
}

/** Автоматичний імпорт операцій з Monobank через особистий токен. */
export function MonoCard() {
  const { data } = useFinance();
  const { run, settings } = useMonoState();
  const [token, setToken] = useState('');
  const [months, setMonths] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState<MonoClientInfo | null>(null);
  const [choices, setChoices] = useState<Record<string, LinkChoice>>({});
  const [showHelp, setShowHelp] = useState(false);
  const seconds = useCountdown(run.waitUntil);

  const linked = data.accounts.filter((a) => a.monoId);

  function startLinking(i: MonoClientInfo) {
    const initial: Record<string, LinkChoice> = {};
    for (const acc of i.accounts) {
      const already = data.accounts.find((a) => a.monoId === acc.id);
      initial[acc.id] = already
        ? already.id === localIdFor(acc.id)
          ? 'new'
          : already.id
        : currencyFor(acc.currencyCode) && (acc.balance !== 0 || acc.creditLimit > 0)
          ? 'new'
          : 'skip';
    }
    setChoices(initial);
    setInfo(i);
  }

  async function connect(e: FormEvent) {
    e.preventDefault();
    if (!token.trim()) return setError('Вставте токен з api.monobank.ua.');
    setBusy(true);
    setError('');
    try {
      startLinking(await connectMono(token, months));
      setToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося підключитися.');
    } finally {
      setBusy(false);
    }
  }

  async function editLinks() {
    if (!settings.token) return;
    setBusy(true);
    setError('');
    try {
      startLinking(await fetchClientInfo(settings.token));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося отримати рахунки.');
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!info) return;
    linkMono(info, choices);
    setInfo(null);
  }

  const header = (
    <div className="mono-head">
      <span className="mono-badge">mono</span>
      <span className="grow">
        <span className="sync-title">Monobank</span>
        <span className="muted small sync-sub">
          {!settings.token
            ? 'Операції завантажуються самі'
            : run.running
              ? seconds > 0
                ? `Monobank дає 1 запит на хвилину, чекаю ${seconds} с`
                : run.message
              : settings.lastRun
                ? `Оновлено ${ago(settings.lastRun)}${settings.lastAdded ? ` · нових операцій: ${settings.lastAdded}` : ''}`
                : 'Підключено'}
        </span>
      </span>
      {settings.token && !info && (
        <button className="icon-btn sm" aria-label="Оновити з Monobank" onClick={() => void runMono()} disabled={run.running}>
          <RefreshCw className={run.running ? 'spin' : ''} />
        </button>
      )}
    </div>
  );

  // Крок 2: привʼязка рахунків.
  if (info) {
    return (
      <section className="card panel" data-testid="mono-card">
        {header}
        <p className="muted small">
          {info.name ? `${info.name}, к` : 'К'}уди записувати операції з кожної картки? Баланс рахунку в застосунку буде таким, як у
          банку.
        </p>
        {info.accounts.map((acc) => {
          const cur = currencyFor(acc.currencyCode);
          return (
            <label key={acc.id} className="mono-link">
              <span className="grow">
                <span className="mono-link-name">{monoAccountName(acc)}</span>
                <span className="muted small">{cur ? formatMoney(ownBalance(acc), cur) : 'валюта не підтримується'}</span>
              </span>
              <select
                className="inline-select"
                value={choices[acc.id] ?? 'skip'}
                disabled={!cur}
                onChange={(e) => setChoices({ ...choices, [acc.id]: e.target.value })}
              >
                <option value="new">Новий рахунок</option>
                {data.accounts
                  .filter((a) => a.currency === cur && !a.archived && a.id !== localIdFor(acc.id))
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                <option value="skip">Не імпортувати</option>
              </select>
            </label>
          );
        })}
        <button className="btn wide" onClick={save}>
          Зберегти й завантажити операції
        </button>
        <button className="btn text" onClick={() => setInfo(null)}>
          Скасувати
        </button>
      </section>
    );
  }

  // Крок 1: введення токена.
  if (!settings.token) {
    return (
      <section className="card panel" data-testid="mono-card">
        {header}
        <form className="mono-form" onSubmit={connect}>
          <ol className="mono-steps small">
            <li>
              Відкрийте{' '}
              <a href="https://api.monobank.ua/" target="_blank" rel="noreferrer">
                api.monobank.ua <ExternalLink size={12} aria-hidden />
              </a>{' '}
              і підтвердьте вхід у застосунку Monobank.
            </li>
            <li>Скопіюйте токен і вставте його сюди.</li>
          </ol>
          <div className="mono-token">
            <KeyRound aria-hidden />
            <input
              type="password"
              autoComplete="off"
              placeholder="Токен Monobank"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              aria-label="Токен Monobank"
            />
          </div>
          <label className="list-row static">
            <span className="grow nowrap">Історія за</span>
            <select className="inline-select" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              <option value={1}>1 місяць</option>
              <option value={3}>3 місяці</option>
              <option value={6}>6 місяців</option>
              <option value={12}>12 місяців</option>
            </select>
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn wide" type="submit" disabled={busy}>
            {busy ? 'Перевіряю…' : 'Підключити'}
          </button>
        </form>
        <button className="list-row" onClick={() => setShowHelp(!showHelp)} aria-expanded={showHelp}>
          <span className="grow small muted">Це безпечно?</span>
          {showHelp ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
        </button>
        {showHelp && (
          <p className="muted small help">
            Токен дає лише перегляд балансу й виписки: переказати гроші з ним не можна. Він зберігається тільки на цьому пристрої й не
            потрапляє в хмару чи резервну копію. Достатньо підключити Monobank на одному пристрої: операції прийдуть на інші через
            синхронізацію. Скасувати доступ можна будь-коли на api.monobank.ua.
          </p>
        )}
      </section>
    );
  }

  // Підключено.
  return (
    <section className="card panel" data-testid="mono-card">
      {header}
      {linked.length > 0 ? (
        <p className="muted small">
          Імпортую в: {linked.map((a) => a.name).join(', ')}. Банки з накопиченнями показуються в «Цілях». Нові операції підтягуються самі кожні пів години, поки застосунок
          відкритий.
        </p>
      ) : (
        <p className="muted small">Жоден рахунок не привʼязано.</p>
      )}
      {(run.error || error) && <p className="error">{run.error || error}</p>}
      <div className="mono-actions">
        <button className="btn text" onClick={() => void editLinks()} disabled={busy || run.running}>
          <Settings2 aria-hidden size={16} /> {busy ? 'Завантажую…' : 'Рахунки'}
        </button>
        <button
          className="btn text danger"
          onClick={() =>
            confirm('Відключити Monobank на цьому пристрої? Уже завантажені операції залишаться.') && disconnectMono()
          }
        >
          <LogOut aria-hidden size={16} /> Відключити
        </button>
      </div>
    </section>
  );
}
