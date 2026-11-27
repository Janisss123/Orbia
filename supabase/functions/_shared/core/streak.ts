import { addDays } from './dates.ts';

export interface StreakState {
  current: number;
  longest: number;
  lastCompletedDate: string | null;
}

/**
 * Apply a completed daily challenge. Only full 7/7 completions count.
 * Completing the same date twice never increases the streak; a gap of one or
 * more UTC calendar days restarts it at 1.
 */
export function applyCompletion(state: StreakState, date: string): StreakState {
  const last = state.lastCompletedDate;
  if (last !== null && last >= date) return state; // same day (or out-of-order): no change
  const current = last !== null && addDays(last, 1) === date ? state.current + 1 : 1;
  return { current, longest: Math.max(state.longest, current), lastCompletedDate: date };
}

/**
 * The streak to display today. A streak survives until the end of the day after
 * the last completion; once a whole UTC day is missed it reads 0.
 */
export function effectiveStreak(state: StreakState, today: string): number {
  const last = state.lastCompletedDate;
  if (!last) return 0;
  return last === today || addDays(last, 1) === today ? state.current : 0;
}
