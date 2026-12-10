import {
  ArrowUpDown,
  ChartNoAxesColumn,
  ChartPie,
  House,
  Settings,
  Tag,
  User,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useFinance } from './lib/context';
import { NotificationBell } from './components/NotificationBell';
import { SyncBadge } from './components/SyncCard';
import { Welcome } from './components/Welcome';
import { LockScreen } from './components/LockScreen';
import { monthOf, todayISO } from './lib/finance';
import { AccountsPage } from './pages/AccountsPage';
import { BudgetsPage } from './pages/BudgetsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { OverviewPage } from './pages/OverviewPage';
import { ReportPage } from './pages/ReportPage';
import { SettingsPage } from './pages/SettingsPage';
import { TransactionsPage } from './pages/TransactionsPage';

export const TABS = [
  { id: 'overview', label: 'Огляд', icon: House },
  { id: 'accounts', label: 'Рахунки', icon: Wallet },
  { id: 'transactions', label: 'Транзакції', icon: ArrowUpDown },
  { id: 'categories', label: 'Категорії', icon: Tag },
  { id: 'budgets', label: 'Бюджети', icon: ChartPie },
  { id: 'report', label: 'Звіт', icon: ChartNoAxesColumn },
  { id: 'settings', label: 'Дані', icon: Settings },
] as const satisfies ReadonlyArray<{ id: string; label: string; icon: LucideIcon }>;

export type TabId = (typeof TABS)[number]['id'];

export function App() {
  const { data, sync } = useFinance();
  const [tab, setTab] = useState<TabId>('overview');
  const [month, setMonth] = useState(() => monthOf(todayISO()));
  // Підвкладка (напр. «Цілі» на сторінці бюджетів) і лічильник для перемонтування сторінки при переході зі сповіщення.
  const [sub, setSub] = useState<{ view?: string; n: number }>({ n: 0 });

  const go = (t: TabId, view?: string) => {
    setTab(t);
    setSub((s) => ({ view, n: s.n + 1 }));
    window.scrollTo({ top: 0 });
  };
  const pageProps = { month, onMonthChange: setMonth, onNavigate: go, initialView: sub.view };

  if (sync.configured && !sync.user) return <LockScreen />;
  // Після входу в Google привітання не показуємо: дані вже є в хмарі або користувач налаштує їх сам.
  if (!data.onboarded && data.transactions.length === 0 && !sync.user) return <Welcome />;

  return (
    <div className="app">
      <header className="topbar">
        <button className="logo" onClick={() => go('overview')} aria-label="На головну">
          dh.
        </button>
        <nav className="desktop-nav" aria-label="Розділи">
          {TABS.map((t) => (
            <button key={t.id} className={t.id === tab ? 'nav-pill active' : 'nav-pill'} onClick={() => go(t.id)}>
              <t.icon aria-hidden size={18} />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="topbar-actions">
          <SyncBadge onClick={() => go('settings')} />
          <NotificationBell
            onOpen={(target) =>
              target === 'goals' || target === 'inflows' ? go('budgets', target) : go(target, target === 'transactions' ? 'recurring' : undefined)
            }
          />
          <button className="icon-btn" aria-label="Мої дані" title="Мої дані" onClick={() => go('settings')}>
            <User aria-hidden />
          </button>
        </div>
      </header>

      <main className="content">
        {tab === 'overview' && <OverviewPage {...pageProps} />}
        {tab === 'accounts' && <AccountsPage />}
        {tab === 'transactions' && <TransactionsPage key={sub.n} {...pageProps} />}
        {tab === 'categories' && <CategoriesPage />}
        {tab === 'budgets' && <BudgetsPage key={sub.n} {...pageProps} />}
        {tab === 'report' && <ReportPage key={sub.n} {...pageProps} />}
        {tab === 'settings' && <SettingsPage />}
      </main>

      <nav className="bottom-nav" aria-label="Розділи">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === tab ? 'bn-item active' : 'bn-item'} onClick={() => go(t.id)}>
            <t.icon aria-hidden />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

export interface PageProps {
  month: string;
  onMonthChange: (m: string) => void;
  onNavigate: (t: TabId, view?: string) => void;
  initialView?: string;
}
