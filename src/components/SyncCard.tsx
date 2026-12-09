import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react';
import { useFinance } from '../lib/context';

export function ago(ts?: number) {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'щойно';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} хв тому`;
  return new Date(ts).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Значок у шапці: стан синхронізації. */
export function SyncBadge({ onClick }: { onClick: () => void }) {
  const { sync } = useFinance();
  if (!sync.configured || !sync.user) return null;
  const bad = sync.status === 'error' || sync.status === 'offline';
  const label =
    sync.status === 'syncing'
      ? 'Синхронізація…'
      : bad
        ? sync.error ?? 'Не синхронізовано'
        : `Синхронізовано ${ago(sync.lastSyncedAt)}`;
  return (
    <button className={`icon-btn sync-badge ${sync.status}`} aria-label={label} title={label} onClick={onClick}>
      {bad ? <CloudOff aria-hidden /> : sync.status === 'syncing' ? <RefreshCw aria-hidden className="spin" /> : <Cloud aria-hidden />}
    </button>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function GoogleButton({ className = 'btn wide google' }: { className?: string }) {
  const { sync } = useFinance();
  return (
    <button className={className} onClick={() => void sync.signIn()} disabled={sync.status === 'signing-in'}>
      <GoogleMark /> {sync.status === 'signing-in' ? 'Входимо…' : 'Увійти через Google'}
    </button>
  );
}

/** Картка на екрані «Дані». */
export function SyncCard() {
  const { sync } = useFinance();

  if (!sync.configured) {
    return (
      <section className="card panel">
        <h2>Синхронізація</h2>
        <p className="muted small">Хмарна синхронізація ще не налаштована. Поки що дані зберігаються лише на цьому пристрої.</p>
      </section>
    );
  }

  if (!sync.user) {
    return (
      <section className="card panel">
        <div className="install">
          <span className="cat-icon lg neutral">
            <Cloud aria-hidden />
          </span>
          <div className="grow">
            <h2>Синхронізація між пристроями</h2>
            <p className="muted small">
              Увійдіть, і дані автоматично зберігатимуться в хмарі та зʼявлятимуться на телефоні й ноутбуці. Без інтернету
              все працює як раніше, зміни відправляться пізніше.
            </p>
          </div>
        </div>
        <GoogleButton />
        {sync.error && <p className="error">{sync.error}</p>}
      </section>
    );
  }

  const bad = sync.status === 'error' || sync.status === 'offline';
  return (
    <section className="card panel">
      <h2>Синхронізація</h2>
      <div className="list-row static">
        <span className={`row-icon ${bad ? 'negative' : 'positive'}`}>{bad ? <CloudOff aria-hidden /> : <Cloud aria-hidden />}</span>
        <span className="grow">
          <span className="sync-title">
            {sync.status === 'syncing' ? 'Синхронізую…' : bad ? 'Не синхронізовано' : 'Усе збережено в хмарі'}
          </span>
          <span className="muted small sync-sub">
            {sync.user.email}
            {sync.lastSyncedAt && !bad ? ` · ${ago(sync.lastSyncedAt)}` : ''}
          </span>
        </span>
        <button className="icon-btn sm" aria-label="Синхронізувати зараз" onClick={sync.syncNow}>
          <RefreshCw className={sync.status === 'syncing' ? 'spin' : ''} />
        </button>
      </div>
      {sync.error && <p className={bad ? 'error' : 'muted small'}>{sync.error}</p>}
      <button
        className="btn text"
        onClick={() => confirm('Вийти з акаунта? Дані на цьому пристрої залишаться.') && void sync.signOut()}
      >
        <LogOut aria-hidden size={16} /> Вийти
      </button>
    </section>
  );
}
