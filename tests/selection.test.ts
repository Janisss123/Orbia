import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '@content/questions.ts';
import { CATEGORY_CYCLE, CATEGORY_WEIGHTS, categoriesForDate, selectDailyQuestions } from '@core/selection.ts';
import { addDays } from '@core/dates.ts';
import type { QuestionCategory } from '@core/types.ts';

describe('daily selection', () => {
  it('builds a 20-slot cycle matching the target distribution', () => {
    expect(CATEGORY_CYCLE.length).toBe(20);
    const counts: Record<string, number> = {};
    for (const c of CATEGORY_CYCLE) counts[c] = (counts[c] ?? 0) + 1;
    expect(counts).toEqual(CATEGORY_WEIGHTS);
  });

  it('hits the exact category mix over any 20 consecutive days', () => {
    for (const start of ['2026-11-27', '2027-03-14', '2026-01-01']) {
      const counts: Record<string, number> = {};
      for (let d = 0; d < 20; d++) for (const c of categoriesForDate(addDays(start, d))) counts[c] = (counts[c] ?? 0) + 1;
      for (const [c, w] of Object.entries(CATEGORY_WEIGHTS)) expect(counts[c]).toBe(w * 7);
    }
  });

  it('includes geography every day without making days monotonous', () => {
    for (let d = 0; d < 60; d++) {
      const cats = categoriesForDate(addDays('2026-11-27', d));
      const geo = cats.filter((c) => c === 'geography').length;
      expect(geo).toBeGreaterThanOrEqual(2);
      expect(geo).toBeLessThanOrEqual(3);
      expect(new Set(cats).size).toBeGreaterThanOrEqual(4);
    }
  });

  it('selects 7 unique, active questions deterministically', () => {
    const a = selectDailyQuestions(QUESTIONS, '2026-12-01');
    const b = selectDailyQuestions(QUESTIONS, '2026-12-01');
    expect(a).toEqual(b);
    expect(a).toHaveLength(7);
    expect(new Set(a).size).toBe(7);
    const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
    const cats = a.map((id) => byId.get(id)!.category).sort();
    expect(cats).toEqual([...categoriesForDate('2026-12-01')].sort());
    // ramps up in difficulty
    const diffs = a.map((id) => byId.get(id)!.difficulty);
    expect([...diffs].sort()).toEqual(diffs);
  });

  it('never picks inactive questions', () => {
    const pool = QUESTIONS.map((q) => ({ ...q, active: q.category !== 'sports' }));
    const ids = selectDailyQuestions(pool, '2026-12-02');
    for (const id of ids) expect(pool.find((q) => q.id === id)!.active).toBe(true);
  });

  it('avoids recently used questions when simulating many days', () => {
    const lastUsed: Record<string, string> = {};
    const seen: string[][] = [];
    let date = '2026-11-27';
    for (let d = 0; d < 25; d++) {
      const ids = selectDailyQuestions(QUESTIONS, date, lastUsed);
      for (const id of ids) lastUsed[id] = date;
      seen.push(ids);
      date = addDays(date, 1);
    }
    // No question repeats within the first 25 days with this pool size.
    const flat = seen.flat();
    expect(new Set(flat).size).toBe(flat.length);
    const counts: Partial<Record<QuestionCategory, number>> = {};
    const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
    for (const id of flat) counts[byId.get(id)!.category] = (counts[byId.get(id)!.category] ?? 0) + 1;
    expect(counts.geography! / flat.length).toBeGreaterThan(0.3);
  });
});
