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

  it('has a substantial pool in every category', () => {
    for (const c of QUESTION_CATEGORIES) expect(QUESTIONS.filter((q) => q.category === c).length).toBeGreaterThanOrEqual(10);
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(200);
  });

  it('keeps geography the most prominent category', () => {
    const geo = QUESTIONS.filter((q) => q.category === 'geography').length;
    for (const c of QUESTION_CATEGORIES.filter((x) => x !== 'geography')) {
      expect(geo).toBeGreaterThan(QUESTIONS.filter((q) => q.category === c).length);
    }
  });

  it('every question is valid and scores its own answer as a bullseye', () => {
    const texts = new Set<string>();
    for (const q of QUESTIONS) {
      expect(q.text.length).toBeGreaterThan(10);
      expect(q.text.trim().endsWith('?') || q.text.trim().endsWith(')')).toBe(true);
      expect(texts.has(q.text)).toBe(false);
      texts.add(q.text);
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
