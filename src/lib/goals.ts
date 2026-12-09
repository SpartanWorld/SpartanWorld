import { monthOf } from './finance';
import type { Cents, Goal } from './types';

export interface GoalProgress {
  ratio: number;
  remaining: Cents;
  /** Скільки місяців лишилось до дедлайну (включно з поточним), або null. */
  monthsLeft: number | null;
  /** Скільки треба відкладати щомісяця (з округленням до гривні вгору), або null. */
  perMonth: Cents | null;
  done: boolean;
}

export function monthsBetween(from: string, to: string): number {
  const [y1, m1] = from.split('-').map(Number);
  const [y2, m2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

export function goalProgress(goal: Goal, today: string): GoalProgress {
  const remaining = Math.max(0, goal.target - goal.saved);
  const ratio = goal.target > 0 ? goal.saved / goal.target : 0;
  const done = remaining === 0;
  if (!goal.deadline || done) return { ratio, remaining, monthsLeft: null, perMonth: null, done };
  const monthsLeft = Math.max(1, monthsBetween(monthOf(today), goal.deadline) + 1);
  return { ratio, remaining, monthsLeft, perMonth: Math.ceil(remaining / monthsLeft / 100) * 100, done };
}
