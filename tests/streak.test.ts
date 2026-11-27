import { describe, expect, it } from 'vitest';
import { applyCompletion, effectiveStreak } from '@core/streak.ts';

const empty = { current: 0, longest: 0, lastCompletedDate: null };

describe('streaks', () => {
  it('starts at 1 on the first completion', () => {
    expect(applyCompletion(empty, '2026-12-01')).toEqual({ current: 1, longest: 1, lastCompletedDate: '2026-12-01' });
  });

  it('increments on consecutive UTC days, including month and year boundaries', () => {
    let s = applyCompletion(empty, '2026-12-30');
    s = applyCompletion(s, '2026-12-31');
    s = applyCompletion(s, '2027-01-01');
    expect(s).toEqual({ current: 3, longest: 3, lastCompletedDate: '2027-01-01' });
  });

  it('does not increase when the same day is completed twice', () => {
    const s = applyCompletion(empty, '2026-12-01');
    expect(applyCompletion(s, '2026-12-01')).toEqual(s);
  });

  it('resets after a missed day but keeps the longest streak', () => {
    let s = applyCompletion(empty, '2026-12-01');
    s = applyCompletion(s, '2026-12-02');
    s = applyCompletion(s, '2026-12-03');
    s = applyCompletion(s, '2026-12-05');
    expect(s).toEqual({ current: 1, longest: 3, lastCompletedDate: '2026-12-05' });
  });

  it('displays 0 once a full day has been missed', () => {
    const s = { current: 4, longest: 9, lastCompletedDate: '2026-12-10' };
    expect(effectiveStreak(s, '2026-12-10')).toBe(4);
    expect(effectiveStreak(s, '2026-12-11')).toBe(4); // still alive today
    expect(effectiveStreak(s, '2026-12-12')).toBe(0);
    expect(effectiveStreak(empty, '2026-12-12')).toBe(0);
  });

  it('handles leap days', () => {
    let s = applyCompletion(empty, '2028-02-28');
    s = applyCompletion(s, '2028-02-29');
    s = applyCompletion(s, '2028-03-01');
    expect(s.current).toBe(3);
  });
});
