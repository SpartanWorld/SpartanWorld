import { Lock } from 'lucide-react';
import { useFinance } from '../lib/context';
import { GoogleButton } from './SyncCard';

/** Застосунок приватний: без входу акаунтом власника нічого не показуємо. */
export function LockScreen() {
  const { sync } = useFinance();
  return (
    <div className="welcome">
      <div className="welcome-inner">
        <div className="logo light">dh.</div>
        {!sync.ready ? (
          <p className="welcome-lead">Завантаження…</p>
        ) : (
          <>
            <h1>Приватний застосунок</h1>
            <p className="welcome-lead">
              <Lock aria-hidden size={16} /> Доступ лише для власника. Увійдіть своїм Google-акаунтом.
            </p>
            <div className="welcome-card">
              <GoogleButton className="btn wide light google" />
              {sync.error && <p className="error">{sync.error}</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
