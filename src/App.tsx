import { useState } from 'react';
import { MonthPicker } from './components/MonthPicker';
import { todayISO, monthOf } from './lib/finance';
import { AccountsPage } from './pages/AccountsPage';
import { BudgetsPage } from './pages/BudgetsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { TransactionsPage } from './pages/TransactionsPage';

const TABS = [
  { id: 'overview', label: 'Огляд' },
  { id: 'transactions', label: 'Операції' },
  { id: 'budgets', label: 'Бюджети' },
  { id: 'accounts', label: 'Рахунки' },
  { id: 'categories', label: 'Категорії' },
  { id: 'settings', label: 'Дані' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function App() {
  const [tab, setTab] = useState<TabId>('overview');
  const [month, setMonth] = useState(() => monthOf(todayISO()));
  const showMonth = tab === 'overview' || tab === 'transactions' || tab === 'budgets';

  return (
    <div className="app">
      <header className="header">
        <h1>Мої фінанси</h1>
        {showMonth && <MonthPicker month={month} onChange={setMonth} />}
      </header>
      <nav className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={t.id === tab ? 'tab active' : 'tab'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <main>
        {tab === 'overview' && <OverviewPage month={month} />}
        {tab === 'transactions' && <TransactionsPage month={month} />}
        {tab === 'budgets' && <BudgetsPage month={month} />}
        {tab === 'accounts' && <AccountsPage />}
        {tab === 'categories' && <CategoriesPage />}
        {tab === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
