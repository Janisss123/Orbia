import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '@content/questions.ts';
import { QUESTION_CATEGORIES } from '@core/types.ts';
import { referenceScale, scoreAnswer } from '@core/scoring.ts';

describe('question pool', () => {
  it('has unique, well-formed ids', () => {
    const ids = QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]{3}-\d{3}$/);
  });

  const active = QUESTIONS.filter((q) => q.active);

  it('has a substantial active pool in every category', () => {
    for (const c of QUESTION_CATEGORIES) expect(active.filter((q) => q.category === c).length).toBeGreaterThanOrEqual(15);
    expect(active.length).toBeGreaterThanOrEqual(250);
  });

  it('keeps retired questions (published challenges reference them)', () => {
    for (const id of ['geo-001', 'sci-001', 'his-001', 'gen-001']) {
      const q = QUESTIONS.find((x) => x.id === id)!;
      expect(q).toBeDefined();
      expect(q.active).toBe(false);
    }
  });

  it('no longer asks the easy, common-knowledge questions', () => {
    const easy = [/^How many countries are there in Africa/, /bones does an adult/, /first iPhone/, /moons does Mars/, /keys does a standard piano/, /squares are on a chessboard/, /Apollo 11/, /Berlin Wall fall/];
    for (const q of active) for (const re of easy) expect(q.text).not.toMatch(re);
  });

  it('uses v2-calibrated scales for every active year question', () => {
    for (const q of active.filter((x) => x.unit === 'year')) expect([25, 40, 60, 100]).toContain(q.scale);
  });

  it('keeps geography the most prominent category', () => {
    const geo = QUESTIONS.filter((q) => q.active && q.category === 'geography').length;
    for (const c of QUESTION_CATEGORIES.filter((x) => x !== 'geography')) {
      expect(geo).toBeGreaterThan(QUESTIONS.filter((q) => q.active && q.category === c).length);
    }
  });

  it('every question is valid and scores its own answer as a bullseye', () => {
    const texts = new Set<string>();
    for (const q of QUESTIONS) {
      expect(q.text.length).toBeGreaterThan(10);
      expect(q.text.trim().endsWith('?') || q.text.trim().endsWith(')')).toBe(true);
      if (q.active) {
        expect(texts.has(q.text)).toBe(false);
        texts.add(q.text);
      }
      expect(Number.isFinite(q.answer)).toBe(true);
      expect(q.source.length).toBeGreaterThan(2);
      expect([1, 2, 3]).toContain(q.difficulty);
      expect(referenceScale(q)).toBeGreaterThan(0);
      expect(Number(q.answer.toFixed(q.decimals))).toBe(q.answer);
      expect(scoreAnswer(q, q.answer).result).toBe('bullseye');
      if (q.unit === 'year') expect(q.scale).toBeDefined();
    }
  });
});
