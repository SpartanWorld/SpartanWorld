import { budgetProgress, expandSplits, monthOf, shiftMonth } from './finance';
import { goalProgress } from './goals';
import { inflowReminders, planUAH } from './inflows';
import { upcoming } from './recurring';
import type { FinanceData } from './types';

export type NoticeTarget = 'budgets' | 'transactions' | 'goals' | 'inflows';

export interface Notice {
  id: string;
  tone: 'danger' | 'warn' | 'info' | 'success';
  title: string;
  text: string;
  target: NoticeTarget;
}

function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** Сповіщення для дзвіночка: перевищені бюджети, близькі до ліміту, платежі найближчими днями, цілі. */
export function buildNotices(data: FinanceData, today: string, fmt: (cents: number) => string): Notice[] {
  const notices: Notice[] = [];
  const month = monthOf(today);

  for (const b of budgetProgress(data, month).sort((x, y) => y.ratio - x.ratio)) {
    const name = b.category?.name ?? 'Категорія';
    if (b.ratio > 1)
      notices.push({
        id: `over-${b.budget.categoryId}`,
        tone: 'danger',
        title: `Бюджет «${name}» перевищено`,
        text: `Витрачено ${fmt(b.spent)} з ${fmt(b.budget.limit)}, понад ліміт ${fmt(-b.remaining)}.`,
        target: 'budgets',
      });
    else if (b.ratio >= 0.9)
      notices.push({
        id: `warn-${b.budget.categoryId}`,
        tone: 'warn',
        title: `«${name}»: ${Math.round(b.ratio * 100)} % бюджету`,
        text: `До кінця місяця лишилось ${fmt(b.remaining)}.`,
        target: 'budgets',
      });
  }

  for (const { r, date } of upcoming(data, 20)) {
    const days = daysBetween(today, date);
    if (days < 0 || days > 3) continue;
    const when = days === 0 ? 'сьогодні' : days === 1 ? 'завтра' : `через ${days} дні`;
    notices.push({
      id: `due-${r.id}-${date}`,
      tone: 'info',
      title: `${r.note}: ${when}`,
      text: `${r.type === 'income' ? 'Очікується надходження' : 'Буде списано'} ${fmt(r.amount)}.`,
      target: 'transactions',
    });
  }

  for (const { inflow: x, kind, overdue } of inflowReminders(data, today)) {
    const sum = fmt(planUAH(x, data) ?? x.amount);
    const when = overdue === 0 ? 'сьогодні' : overdue === 1 ? 'з учора' : `уже ${overdue} дн.`;
    notices.push(
      kind === 'invoice'
        ? {
            id: `inflow-invoice-${x.id}`,
            tone: overdue > 0 ? 'warn' : 'info',
            title: `Виставити рахунок клієнту ${x.client}`,
            text: `План ${sum}, ${when}. Позначте «Рахунок виставлено» у Надходженнях.`,
            target: 'inflows',
          }
        : {
            id: `inflow-await-${x.id}`,
            tone: 'warn',
            title: `${x.client} ще не оплатив`,
            text: `Рахунок на ${sum}, від дати плану минуло ${overdue} дн.`,
            target: 'inflows',
          },
    );
  }

  for (const g of data.goals ?? []) {
    const p = goalProgress(g, today);
    if (!p.done && g.deadline && g.deadline < month)
      notices.push({
        id: `goal-late-${g.id}`,
        tone: 'warn',
        title: `Ціль «${g.name}»: термін минув`,
        text: `Лишилось зібрати ${fmt(p.remaining)}. Можна перенести дату.`,
        target: 'goals',
      });
    else if (!p.done && g.deadline === month)
      notices.push({
        id: `goal-month-${g.id}`,
        tone: 'info',
        title: `Ціль «${g.name}»: останній місяць`,
        text: `Лишилось зібрати ${fmt(p.remaining)}.`,
        target: 'goals',
      });
  }

  return notices;
}

/** Порівняння витрат за категоріями з попереднім місяцем (UAH). */
export interface CategoryChange {
  categoryId: string | undefined;
  name: string;
  current: number;
  previous: number;
  diff: number;
}

/**
 * Якщо `month` — поточний місяць, порівнюємо з тими самими днями попереднього місяця
 * (1–9 грудня з 1–9 листопада), щоб неповний місяць не виглядав «економнішим».
 */
export function compareWithPrevious(
  data: Pick<FinanceData, 'accounts' | 'transactions' | 'categories'>,
  month: string,
  today?: string,
): { prevMonth: string; current: number; previous: number; changes: CategoryChange[]; uptoDay: number | null } {
  const prevMonth = shiftMonth(month, -1);
  const uptoDay = today && monthOf(today) === month ? Number(today.slice(8, 10)) : null;
  const uah = new Set(data.accounts.filter((a) => a.currency === 'UAH').map((a) => a.id));
  const sums = new Map<string, { cur: number; prev: number }>();
  let current = 0;
  let previous = 0;
  for (const t of expandSplits(data.transactions)) {
    if (t.type !== 'expense' || !uah.has(t.accountId)) continue;
    const m = monthOf(t.date);
    if (m !== month && m !== prevMonth) continue;
    if (uptoDay !== null && Number(t.date.slice(8, 10)) > uptoDay) continue;
    const key = t.categoryId ?? '';
    const row = sums.get(key) ?? { cur: 0, prev: 0 };
    if (m === month) {
      row.cur += t.amount;
      current += t.amount;
    } else {
      row.prev += t.amount;
      previous += t.amount;
    }
    sums.set(key, row);
  }
  const changes = [...sums.entries()]
    .map(([key, v]) => ({
      categoryId: key || undefined,
      name: data.categories.find((c) => c.id === key)?.name ?? 'Без категорії',
      current: v.cur,
      previous: v.prev,
      diff: v.cur - v.prev,
    }))
    .filter((c) => c.diff !== 0)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  return { prevMonth, current, previous, changes, uptoDay };
}
