import type { Comparison } from './types.ts';

/** Minimum number of *other* completed players before a percentile is shown. */
export const MIN_OTHER_PLAYERS = 5;

/**
 * Global comparison for one daily challenge, using only completed attempts.
 *
 * - rank: standard competition ranking ("1224"): 1 + number of strictly higher scores.
 *   Tied scores share a rank.
 * - outperformed: number of other players with a strictly lower score. Ties are
 *   never counted as outperformed.
 * - percentile: floor(100 × outperformed / (players − 1)), so it is never
 *   overstated. Null when fewer than MIN_OTHER_PLAYERS others have finished.
 */
export function buildComparison(counts: { higher: number; lower: number; total: number }): Comparison {
  const { higher, lower, total } = counts;
  if (total <= 0) return { rank: null, totalPlayers: 0, outperformed: 0, percentile: null };
  const others = total - 1;
  return {
    rank: higher + 1,
    totalPlayers: total,
    outperformed: lower,
    percentile: others >= MIN_OTHER_PLAYERS ? Math.floor((100 * lower) / others) : null,
  };
}

export function countScores(scores: number[], mine: number) {
  let higher = 0;
  let lower = 0;
  for (const s of scores) {
    if (s > mine) higher++;
    else if (s < mine) lower++;
  }
  return { higher, lower, total: scores.length };
}

export interface RankableRow {
  userId: string;
  score: number;
  completedAt: string;
}

/**
 * Stable leaderboard order: score desc, then earliest completion, then user id.
 * Displayed rank uses competition ranking so equal scores share a rank.
 */
export function rankRows<T extends RankableRow>(rows: T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) =>
    b.score !== a.score
      ? b.score - a.score
      : a.completedAt !== b.completedAt
        ? a.completedAt < b.completedAt
          ? -1
          : 1
        : a.userId < b.userId
          ? -1
          : a.userId > b.userId
            ? 1
            : 0,
  );
  let rank = 0;
  return sorted.map((row, i) => {
    if (i === 0 || sorted[i - 1].score !== row.score) rank = i + 1;
    return { ...row, rank };
  });
}
