import {
  ArrowUpDown,
  Bell,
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
import { budgetProgress, monthOf, todayISO } from './lib/finance';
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
  const { data } = useFinance();
  const [tab, setTab] = useState<TabId>('overview');
  const [month, setMonth] = useState(() => monthOf(todayISO()));
  const overBudget = budgetProgress(data, monthOf(todayISO())).filter((b) => b.ratio > 1).length;

  const go = (t: TabId) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };
  const pageProps = { month, onMonthChange: setMonth, onNavigate: go };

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
          <button
            className="icon-btn"
            aria-label={overBudget ? `Перевищено бюджетів: ${overBudget}` : 'Сповіщення'}
            title={overBudget ? `Перевищено бюджетів цього місяця: ${overBudget}` : 'Нових сповіщень немає'}
            onClick={() => go('budgets')}
          >
            <Bell aria-hidden />
            {overBudget > 0 && <span className="badge">{overBudget}</span>}
          </button>
          <button className="icon-btn" aria-label="Мої дані" title="Мої дані" onClick={() => go('settings')}>
            <User aria-hidden />
          </button>
        </div>
      </header>

      <main className="content">
        {tab === 'overview' && <OverviewPage {...pageProps} />}
        {tab === 'accounts' && <AccountsPage />}
        {tab === 'transactions' && <TransactionsPage {...pageProps} />}
        {tab === 'categories' && <CategoriesPage />}
        {tab === 'budgets' && <BudgetsPage {...pageProps} />}
        {tab === 'report' && <ReportPage {...pageProps} />}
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
  onNavigate: (t: TabId) => void;
}
