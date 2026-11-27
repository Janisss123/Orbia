import { challengeNumber } from './dates.ts';
import { hashUnit } from './hash.ts';
import { QUESTIONS_PER_DAY } from './scoring.ts';
import type { Question, QuestionCategory } from './types.ts';

/**
 * Long-run category mix (weights out of 20 slots):
 * geography 35 %, general knowledge 20 %, history / science / nature 10 % each,
 * sports / business / entertainment 5 % each.
 */
export const CATEGORY_WEIGHTS: Record<QuestionCategory, number> = {
  geography: 7,
  general: 4,
  history: 2,
  science: 2,
  nature: 2,
  sports: 1,
  business: 1,
  entertainment: 1,
};

/**
 * A repeating slot sequence built with smooth weighted round-robin, which
 * spreads each category as evenly as possible. Because 7 and 20 are coprime,
 * any 20 consecutive days use every slot exactly 7 times, so the target mix
 * is hit precisely over each 20-day cycle without forcing it into a single day.
 */
export const CATEGORY_CYCLE: QuestionCategory[] = (() => {
  const entries = Object.entries(CATEGORY_WEIGHTS) as [QuestionCategory, number][];
  const total = entries.reduce((s, [, w]) => s + w, 0);
  const current = new Map<QuestionCategory, number>(entries.map(([c]) => [c, 0]));
  const out: QuestionCategory[] = [];
  for (let i = 0; i < total; i++) {
    let best: QuestionCategory | null = null;
    for (const [c, w] of entries) {
      current.set(c, current.get(c)! + w);
      if (best === null || current.get(c)! > current.get(best)!) best = c;
    }
    current.set(best!, current.get(best!)! - total);
    out.push(best!);
  }
  return out;
})();

export function categoriesForDate(date: string): QuestionCategory[] {
  const n = challengeNumber(date) - 1;
  const len = CATEGORY_CYCLE.length;
  const out: QuestionCategory[] = [];
  for (let k = 0; k < QUESTIONS_PER_DAY; k++) {
    const slot = (((n * QUESTIONS_PER_DAY + k) % len) + len) % len;
    out.push(CATEGORY_CYCLE[slot]);
  }
  return out;
}

/**
 * Pick the 7 questions for a date.
 *
 * `lastUsed` maps question id → the most recent date it appeared. Within each
 * category slot the least-recently-used question wins (never-used first), with
 * a date-seeded hash breaking ties so the order feels random. Output is sorted
 * by difficulty so each day ramps up gently. Pure and deterministic.
 */
export function selectDailyQuestions(
  pool: Question[],
  date: string,
  lastUsed: Record<string, string> = {},
): string[] {
  const active = pool.filter((q) => q.active);
  if (active.length < QUESTIONS_PER_DAY) {
    throw new Error(`Question pool too small: ${active.length} active questions`);
  }
  const chosen = new Set<string>();
  const picks: Question[] = [];
  const rank = (q: Question) => [lastUsed[q.id] ?? '0000-00-00', hashUnit(`${date}|${q.id}`)] as const;
  const better = (a: Question, b: Question) => {
    const [ua, ha] = rank(a);
    const [ub, hb] = rank(b);
    return ua !== ub ? ua < ub : ha < hb;
  };

  for (const category of categoriesForDate(date)) {
    let candidates = active.filter((q) => q.category === category && !chosen.has(q.id));
    if (candidates.length === 0) candidates = active.filter((q) => !chosen.has(q.id));
    let best = candidates[0];
    for (const q of candidates) if (better(q, best)) best = q;
    chosen.add(best.id);
    picks.push(best);
  }

  picks.sort((a, b) =>
    a.difficulty !== b.difficulty
      ? a.difficulty - b.difficulty
      : hashUnit(`${date}#${a.id}`) - hashUnit(`${date}#${b.id}`),
  );
  return picks.map((q) => q.id);
}
