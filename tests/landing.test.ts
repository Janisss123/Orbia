import { describe, expect, it } from 'vitest';
import { LANDING_BANDS, RING_EDGES, landingFor, landingRadius } from '@/game/landing';
import { CURRENT_SCORING_VERSION, SCORING_VERSIONS, scoreAnswer } from '@core/scoring.ts';
import type { ResultCategory } from '@core/types.ts';

const ringOf = (r: number): ResultCategory =>
  r <= RING_EDGES.gold
    ? 'bullseye'
    : r <= RING_EDGES.purple
      ? 'extremely_close'
      : r <= RING_EDGES.red
        ? 'close'
        : r <= RING_EDGES.green
          ? 'far_away'
          : 'completely_wrong';

describe('arrow landing geometry', () => {
  it('keeps every band strictly inside its scoring ring', () => {
    for (const [cat, [lo, hi]] of Object.entries(LANDING_BANDS) as [ResultCategory, [number, number]][]) {
      expect(ringOf(lo + 1e-9)).toBe(cat);
      expect(ringOf(hi)).toBe(cat);
    }
    expect(LANDING_BANDS.completely_wrong[0]).toBeGreaterThan(RING_EDGES.rim);
  });

  it('never lands a less accurate answer closer to the centre', () => {
    const q = { answer: 1000 };
    let prevR = -1;
    for (let g = 1000; g <= 4000; g += 1.5) {
      const s = scoreAnswer(q, g);
      const r = landingRadius(s.result, s.error, 'k');
      if (s.result !== 'bullseye') expect(r).toBeGreaterThanOrEqual(prevR);
      prevR = Math.max(prevR, r);
      expect(ringOf(r)).toBe(s.result);
    }
  });

  it('lands in the right ring for random questions, errors and keys', () => {
    for (let i = 0; i < 2000; i++) {
      const answer = (Math.random() - 0.3) * 10 ** Math.floor(Math.random() * 9);
      const scale = Math.random() < 0.3 ? 40 : undefined;
      const guess = answer + (Math.random() - 0.5) * Math.abs(answer || 1) * Math.random() * 3;
      const s = scoreAnswer({ answer, scale }, guess);
      const L = landingFor({ ...s, questionId: `q${i}`, index: i % 7 }, '2026-12-01');
      expect(ringOf(L.r)).toBe(s.result);
      expect(Math.hypot(L.ux, L.uy)).toBeCloseTo(L.r, 9);
      expect(L.hit).toBe(s.result !== 'completely_wrong');
    }
  });

  it('is deterministic for the same shot', () => {
    const shot = { result: 'close' as const, error: 0.1, questionId: 'geo-001', index: 2 };
    expect(landingFor(shot, '2026-12-01')).toEqual(landingFor(shot, '2026-12-01'));
  });

  it('puts misses on the archer side so they never cross the target face', () => {
    for (let i = 0; i < 500; i++) {
      const L = landingFor({ result: 'completely_wrong', error: 1 + i, questionId: `m${i}`, index: i % 7 }, '2026-12-01');
      const deg = (L.angle * 180) / Math.PI;
      expect(deg).toBeGreaterThanOrEqual(100);
      expect(deg).toBeLessThanOrEqual(260);
    }
  });

  it('maps both scoring versions to the right rings', () => {
    for (const v of ['v1', 'v2']) {
      for (let e = 0.001; e < 5; e *= 1.07) {
        const s = scoreAnswer({ answer: 1 }, 1 + e, v);
        expect(ringOf(landingRadius(s.result, s.error, 'k', v))).toBe(s.result);
      }
    }
  });

  it('handles the versioned thresholds', () => {
    const t = SCORING_VERSIONS[CURRENT_SCORING_VERSION];
    expect(landingRadius('extremely_close', t.extremelyClose, 'k')).toBeCloseTo(LANDING_BANDS.extremely_close[1]);
    expect(landingRadius('far_away', t.farAway, 'k')).toBeCloseTo(LANDING_BANDS.far_away[1]);
    expect(landingRadius('completely_wrong', 1e12, 'k')).toBeCloseTo(LANDING_BANDS.completely_wrong[1]);
  });
});
