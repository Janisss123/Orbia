import { describe, expect, it } from 'vitest';
import { MIN_OTHER_PLAYERS, buildComparison, countScores, rankRows } from '@core/ranking.ts';

describe('percentile & rank', () => {
  it('reports not-enough-data honestly', () => {
    expect(buildComparison({ higher: 0, lower: 0, total: 0 })).toEqual({ rank: null, totalPlayers: 0, outperformed: 0, percentile: null });
    const few = buildComparison(countScores([5000, 3000, 2000], 5000));
    expect(few.rank).toBe(1);
    expect(few.percentile).toBeNull();
  });

  it('counts only strictly lower scores as outperformed', () => {
    const scores = [7000, 5250, 5250, 4000, 3000, 2000, 1000, 0];
    const c = buildComparison(countScores(scores, 5250));
    expect(c.rank).toBe(2);
    expect(c.outperformed).toBe(5);
    expect(c.totalPlayers).toBe(8);
    expect(c.percentile).toBe(Math.floor((100 * 5) / 7)); // 71
  });

  it('floors the percentile so it is never overstated', () => {
    const scores = [3000, 1, 1, 1, 1, 1, 0]; // 6 others, all lower
    expect(buildComparison(countScores(scores, 3000)).percentile).toBe(100);
    const s2 = [3000, 3000, 1, 1, 1, 1, 1];
    expect(buildComparison(countScores(s2, 3000)).percentile).toBe(83);
  });

  it('requires at least MIN_OTHER_PLAYERS others', () => {
    const scores = Array.from({ length: MIN_OTHER_PLAYERS }, (_, i) => i);
    expect(buildComparison(countScores(scores, 0)).percentile).toBeNull();
    expect(buildComparison(countScores([...scores, 100], 100)).percentile).toBe(100);
  });

  it('ranks ties together with a stable order', () => {
    const rows = rankRows([
      { userId: 'c', score: 5000, completedAt: '2026-12-01T10:00:00Z' },
      { userId: 'a', score: 6000, completedAt: '2026-12-01T12:00:00Z' },
      { userId: 'b', score: 5000, completedAt: '2026-12-01T09:00:00Z' },
      { userId: 'd', score: 5000, completedAt: '2026-12-01T09:00:00Z' },
      { userId: 'e', score: 1000, completedAt: '2026-12-01T08:00:00Z' },
    ]);
    expect(rows.map((r) => [r.userId, r.rank])).toEqual([
      ['a', 1],
      ['b', 2],
      ['d', 2],
      ['c', 2],
      ['e', 5],
    ]);
  });
});
