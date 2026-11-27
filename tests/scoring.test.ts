import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCORING_VERSION,
  MAX_DAILY_SCORE,
  POINTS,
  QUESTIONS_PER_DAY,
  SCORING_VERSIONS,
  parseAnswerInput,
  referenceScale,
  scoreAnswer,
} from '@core/scoring.ts';
import { scoreAnswer as scoreV } from '@core/scoring.ts';

const q = (answer: number, scale?: number) => ({ answer, scale });

describe('scoreAnswer — five categories', () => {
  it('awards BULLSEYE only for the exact answer', () => {
    expect(scoreAnswer(q(54), 54)).toMatchObject({ result: 'bullseye', points: 1000, error: 0 });
    expect(scoreAnswer(q(54), 54.0000001).result).not.toBe('bullseye');
    expect(scoreAnswer(q(54), 53).result).not.toBe('bullseye');
  });

  it('uses the v2 thresholds for new challenges (10 % / 30 % / 75 %, inclusive)', () => {
    expect(CURRENT_SCORING_VERSION).toBe('v2');
    expect(SCORING_VERSIONS.v2).toEqual({ extremelyClose: 0.1, close: 0.3, farAway: 0.75 });
    // the worked example: correct answer 10,000
    expect(scoreAnswer(q(10000), 10000).result).toBe('bullseye');
    expect(scoreAnswer(q(10000), 9500).result).toBe('extremely_close');
    expect(scoreAnswer(q(10000), 8000).result).toBe('close');
    expect(scoreAnswer(q(10000), 5000).result).toBe('far_away');
    expect(scoreAnswer(q(10000), 1000).result).toBe('completely_wrong');
    // exact boundaries are inclusive
    expect(scoreAnswer(q(10000), 9000).result).toBe('extremely_close');
    expect(scoreAnswer(q(10000), 11000).result).toBe('extremely_close');
    expect(scoreAnswer(q(10000), 8999.99).result).toBe('close');
    expect(scoreAnswer(q(10000), 7000).result).toBe('close');
    expect(scoreAnswer(q(10000), 6999.99).result).toBe('far_away');
    expect(scoreAnswer(q(10000), 2500).result).toBe('far_away');
    expect(scoreAnswer(q(10000), 17500).result).toBe('far_away');
    expect(scoreAnswer(q(10000), 2499.99).result).toBe('completely_wrong');
    expect(scoreAnswer(q(10000), 17500.01).result).toBe('completely_wrong');
  });

  it('keeps v1 available so published v1 challenges never change', () => {
    expect(scoreAnswer(q(10000), 9500, 'v1').result).toBe('extremely_close');
    expect(scoreAnswer(q(10000), 8000, 'v1').result).toBe('far_away');
    expect(scoreAnswer(q(10000), 5000, 'v1').result).toBe('completely_wrong');
  });

  for (const version of ['v1', 'v2']) {
  it(`maps errors to categories with inclusive upper bounds (${version})`, () => {
    const t = SCORING_VERSIONS[version];
    const sc = (a: number, g: number) => scoreAnswer(q(a), g, version);
    // answer 1000, relative error = |g − 1000| / 1000
    expect(sc(1000, 1000 + 1000 * t.extremelyClose).result).toBe('extremely_close');
    expect(sc(1000, 1000 + 1000 * t.extremelyClose + 0.001).result).toBe('close');
    expect(sc(1000, 1000 + 1000 * t.close).result).toBe('close');
    expect(sc(1000, 1000 + 1000 * t.close + 0.001).result).toBe('far_away');
    expect(sc(1000, 1000 + 1000 * t.farAway).result).toBe('far_away');
    expect(sc(1000, 1000 + 1000 * t.farAway + 0.001).result).toBe('completely_wrong');
  });
  }

  it('gives the documented points', () => {
    expect(POINTS).toEqual({ bullseye: 1000, extremely_close: 750, close: 500, far_away: 250, completely_wrong: 0 });
    expect(MAX_DAILY_SCORE).toBe(7000);
    expect(QUESTIONS_PER_DAY * POINTS.bullseye).toBe(7000);
  });

  it('is symmetric around the answer', () => {
    expect(scoreAnswer(q(200), 210).result).toBe(scoreAnswer(q(200), 190).result);
    expect(scoreAnswer(q(200), 210).error).toBeCloseTo(scoreAnswer(q(200), 190).error);
  });

  it('is deterministic', () => {
    for (let i = 0; i < 50; i++) expect(scoreAnswer(q(8849), 8000)).toEqual(scoreAnswer(q(8849), 8000));
  });

  it('treats more accurate guesses as never worse', () => {
    const order = ['bullseye', 'extremely_close', 'close', 'far_away', 'completely_wrong'];
    let prev = 0;
    for (let g = 1000; g <= 2000; g += 7) {
      const r = order.indexOf(scoreAnswer(q(1000), g).result);
      expect(r).toBeGreaterThanOrEqual(prev);
      prev = r;
    }
  });
});

describe('scoreAnswer — unusual values (v1 reference)', () => {
  const scoreAnswer = (qq: { answer: number; scale?: number }, g: number, v = 'v1') => scoreV(qq, g, v);
  it('never divides by zero for a zero answer', () => {
    expect(referenceScale(q(0))).toBe(1);
    expect(scoreAnswer(q(0), 0).result).toBe('bullseye');
    const r = scoreAnswer(q(0), 0.03);
    expect(Number.isFinite(r.error)).toBe(true);
    expect(r.result).toBe('extremely_close');
    expect(scoreAnswer(q(0), 5).result).toBe('completely_wrong');
  });

  it('handles negative answers and guesses', () => {
    expect(scoreAnswer(q(-86), -86).result).toBe('bullseye');
    expect(scoreAnswer(q(-86), -84).result).toBe('extremely_close');
    expect(scoreAnswer(q(-86), -80).result).toBe('close');
    expect(scoreAnswer(q(-86), 86).result).toBe('completely_wrong');
    expect(scoreAnswer(q(-273.15), -273.15).result).toBe('bullseye');
  });

  it('handles BC years with an absolute scale', () => {
    const caesar = q(-44, 150);
    expect(scoreAnswer(caesar, -44).result).toBe('bullseye');
    expect(scoreAnswer(caesar, -50).result).toBe('extremely_close');
    expect(scoreAnswer(caesar, -30).result).toBe('close');
    expect(scoreAnswer(caesar, 0).result).toBe('far_away');
    expect(scoreAnswer(caesar, 44).result).toBe('completely_wrong');
    expect(scoreAnswer(caesar, 500).result).toBe('completely_wrong');
  });

  it('uses absolute scales for modern years', () => {
    const iphone = q(2007, 40);
    expect(scoreAnswer(iphone, 2008).result).toBe('extremely_close');
    expect(scoreAnswer(iphone, 2012).result).toBe('close');
    expect(scoreAnswer(iphone, 1995).result).toBe('far_away');
    expect(scoreAnswer(iphone, 1980).result).toBe('completely_wrong');
  });

  it('handles decimals without float noise', () => {
    expect(scoreAnswer(q(2.54, 1), 2.54).result).toBe('bullseye');
    expect(scoreAnswer(q(9.58, 2), 9.58).result).toBe('bullseye');
    expect(scoreAnswer(q(0.3), 0.1 + 0.2).result).toBe('bullseye');
    expect(scoreAnswer(q(9.58, 2), 9.63).result).toBe('extremely_close');
    expect(scoreAnswer(q(9.58, 2), 9.8).result).toBe('close');
  });

  it('handles very large and very small quantities', () => {
    expect(scoreAnswer(q(331449281), 331449281).result).toBe('bullseye');
    expect(scoreAnswer(q(331449281), 330000000).result).toBe('extremely_close');
    expect(scoreAnswer(q(331449281), 1e15).result).toBe('completely_wrong');
    expect(scoreAnswer(q(2, 4), 3).result).toBe('far_away');
    expect(scoreAnswer(q(2, 4), 1).result).toBe('far_away');
    expect(scoreAnswer(q(2, 4), 4).result).toBe('completely_wrong');
  });

  it('rejects non-finite input', () => {
    expect(() => scoreAnswer(q(1), Number.NaN)).toThrow();
    expect(() => scoreAnswer(q(1), Infinity)).toThrow();
    expect(() => scoreAnswer(q(1), 1e16)).toThrow();
    expect(() => scoreAnswer(q(1), 1, 'v999')).toThrow();
  });
});

describe('scoreAnswer — special cases under v2', () => {
  it('keeps year questions fair with absolute scales', () => {
    const y = q(1863, 25); // modern year scale
    expect(scoreAnswer(y, 1863).result).toBe('bullseye');
    expect(scoreAnswer(y, 1861).result).toBe('extremely_close');
    expect(scoreAnswer(y, 1870).result).toBe('close');
    expect(scoreAnswer(y, 1880).result).toBe('far_away');
    expect(scoreAnswer(y, 1900).result).toBe('completely_wrong');
    // relative error would have called 1700 'extremely close' — the scale prevents it
    expect(scoreAnswer(y, 1700).result).toBe('completely_wrong');
  });

  it('handles zero, negatives, decimals, tiny and huge answers', () => {
    expect(scoreAnswer(q(0, 10), 0).result).toBe('bullseye');
    expect(scoreAnswer(q(0, 10), 2).result).toBe('close');
    expect(scoreAnswer(q(-89.2), -82).result).toBe('extremely_close');
    expect(scoreAnswer(q(-89.2), -80).result).toBe('close');
    expect(scoreAnswer(q(-89.2), 89.2).result).toBe('completely_wrong');
    expect(scoreAnswer(q(-753, 100), -745).result).toBe('extremely_close');
    expect(scoreAnswer(q(-753, 100), -700).result).toBe('far_away');
    expect(scoreAnswer(q(7.26), 7.26).result).toBe('bullseye');
    expect(scoreAnswer(q(7.26), 8).result).toBe('close');
    expect(scoreAnswer(q(2, 4), 3).result).toBe('close');
    expect(scoreAnswer(q(2, 4), 5).result).toBe('far_away');
    expect(scoreAnswer(q(2, 4), 6).result).toBe('completely_wrong');
    expect(scoreAnswer(q(126146099), 120000000).result).toBe('extremely_close');
    expect(scoreAnswer(q(126146099), 1e9).result).toBe('completely_wrong');
  });
});

describe('parseAnswerInput', () => {
  it.each([
    ['8849', 8849],
    ['8,849', 8849],
    ['1,000,000', 1000000],
    ['1 000 000', 1000000],
    ['-86', -86],
    ['−273.15', -273.15],
    ['3,5', 3.5],
    ['.5', 0.5],
    ['+12', 12],
    ['0', 0],
    ['2.54', 2.54],
  ])('parses %s', (raw, expected) => expect(parseAnswerInput(raw)).toBe(expected));

  it.each(['', 'abc', '1.2.3', '12e5', '--4', '1,23,4', 'NaN', 'Infinity', '9'.repeat(40)])('rejects %s', (raw) =>
    expect(parseAnswerInput(raw)).toBeNull(),
  );
});
