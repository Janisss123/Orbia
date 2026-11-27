import type { Question, ResultCategory } from './types.ts';

/**
 * ORBIA scoring.
 *
 * Every question has a reference scale `s` (default |answer|, i.e. relative
 * error). The normalised error is  e = |guess − answer| / s.
 *
 *   e === 0 (exact)        → BULLSEYE          1000
 *   e ≤ extremelyClose     → EXTREMELY CLOSE    750
 *   e ≤ close              → CLOSE              500
 *   e ≤ farAway            → FAR AWAY           250
 *   otherwise              → COMPLETELY WRONG     0
 *
 *   v1 (launch):     5 % / 15 % / 40 %
 *   v2 (current):   10 % / 30 % / 75 %  — more forgiving, paired with harder questions
 *
 * Thresholds are versioned. A daily challenge stores the version it was
 * published with and every attempt stores the version it was scored with,
 * so thresholds can never change underneath an active challenge.
 */

export interface ScoringThresholds {
  extremelyClose: number;
  close: number;
  farAway: number;
}

export const SCORING_VERSIONS: Record<string, ScoringThresholds> = {
  v1: { extremelyClose: 0.05, close: 0.15, farAway: 0.4 },
  v2: { extremelyClose: 0.1, close: 0.3, farAway: 0.75 },
};

/** Version stamped on newly published challenges. Older challenges keep theirs. */
export const CURRENT_SCORING_VERSION = 'v2';

export const POINTS: Record<ResultCategory, number> = {
  bullseye: 1000,
  extremely_close: 750,
  close: 500,
  far_away: 250,
  completely_wrong: 0,
};

export const QUESTIONS_PER_DAY = 7;
export const MAX_DAILY_SCORE = QUESTIONS_PER_DAY * POINTS.bullseye; // 7000

/** Largest magnitude accepted as an answer. */
export const MAX_ABS_ANSWER = 1e15;

export interface ScoreOutcome {
  result: ResultCategory;
  points: number;
  /** Normalised error (0 for an exact answer). */
  error: number;
  /** guess − answer */
  difference: number;
}

export function referenceScale(q: Pick<Question, 'answer' | 'scale'>): number {
  const s = q.scale ?? Math.abs(q.answer);
  // Never divide by zero: a zero answer without an explicit scale uses 1 unit.
  return Number.isFinite(s) && s > 0 ? s : 1;
}

/** Exact match, tolerant only of binary floating-point representation noise. */
export function isExact(guess: number, answer: number): boolean {
  const eps = 1e-9 * Math.max(1, Math.abs(answer));
  return Math.abs(guess - answer) <= eps;
}

export function isValidAnswer(guess: unknown): guess is number {
  return typeof guess === 'number' && Number.isFinite(guess) && Math.abs(guess) <= MAX_ABS_ANSWER;
}

export function scoreAnswer(
  q: Pick<Question, 'answer' | 'scale'>,
  guess: number,
  version: string = CURRENT_SCORING_VERSION,
): ScoreOutcome {
  const t = SCORING_VERSIONS[version];
  if (!t) throw new Error(`Unknown scoring version: ${version}`);
  if (!isValidAnswer(guess)) throw new Error('Answer must be a finite number');

  const difference = guess - q.answer;
  if (isExact(guess, q.answer)) {
    return { result: 'bullseye', points: POINTS.bullseye, error: 0, difference: 0 };
  }
  const error = Math.abs(difference) / referenceScale(q);
  let result: ResultCategory;
  if (error <= t.extremelyClose) result = 'extremely_close';
  else if (error <= t.close) result = 'close';
  else if (error <= t.farAway) result = 'far_away';
  else result = 'completely_wrong';
  return { result, points: POINTS[result], error, difference };
}

/**
 * Parse what a player typed. Accepts thousands separators ("8,849", "1 000 000"),
 * a decimal comma when unambiguous ("3,5"), unicode minus signs, and a leading "+".
 * Returns null for anything that is not a plain number.
 */
export function parseAnswerInput(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().replace(/[−‒–—]/g, '-');
  s = s.replace(/[\s  _']/g, '');
  if (s.length === 0 || s.length > 32) return null;
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^[+-]?\d+,\d+$/.test(s)) {
    s = s.replace(',', '.');
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return isValidAnswer(n) ? n : null;
}

export function emptyCounts(): Record<ResultCategory, number> {
  return { bullseye: 0, extremely_close: 0, close: 0, far_away: 0, completely_wrong: 0 };
}
