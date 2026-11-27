import { describe, expect, it } from 'vitest';
import { formatAnswer, formatCountdown, formatDifference } from '@/lib/format';
import { validateDisplayName, anonymousLabel } from '@core/names.ts';

describe('formatting', () => {
  it('formats answers with units, years and BC dates', () => {
    expect(formatAnswer(8849, 'm')).toBe('8,849 m');
    expect(formatAnswer(2007, 'year')).toBe('2007');
    expect(formatAnswer(-44, 'year')).toBe('44 BC');
    expect(formatAnswer(2.54, 'cm', 2)).toBe('2.54 cm');
    expect(formatAnswer(-273.15, '°C', 2)).toBe('-273.15 °C');
    expect(formatAnswer(1984, 'number')).toBe('1984');
    expect(formatAnswer(79, '')).toBe('79');
    expect(formatAnswer(331449281, 'people')).toBe('331,449,281 people');
  });

  it('formats differences', () => {
    expect(formatDifference(0, 'm')).toBe('Exact!');
    expect(formatDifference(-349, 'm')).toBe('−349 m');
    expect(formatDifference(1, 'year')).toBe('+1 year');
    expect(formatDifference(12, 'year')).toBe('+12 years');
    expect(formatDifference(0.05, 's', 2)).toBe('+0.05 s');
  });

  it('formats countdowns', () => {
    expect(formatCountdown(3_723_000)).toBe('01:02:03');
    expect(formatCountdown(-5)).toBe('00:00:00');
  });
});

describe('display names', () => {
  it('accepts reasonable names and rejects abuse', () => {
    expect(validateDisplayName('Robin Hood')).toEqual({ ok: true, value: 'Robin Hood' });
    expect(validateDisplayName('archer_99')).toMatchObject({ ok: true });
    expect(validateDisplayName('12345').ok).toBe(false);
    expect(validateDisplayName('x').ok).toBe(false);
    expect(validateDisplayName('a'.repeat(17)).ok).toBe(false);
    expect(validateDisplayName('Ｒobin').ok).toBe(false); // full-width homoglyph
    expect(validateDisplayName('<script>').ok).toBe(false);
    expect(validateDisplayName('F.U.C.K').ok).toBe(false);
    expect(validateDisplayName('0rbia').ok).toBe(false);
    expect(validateDisplayName(42).ok).toBe(false);
  });

  it('generates stable anonymous labels without personal data', () => {
    const id = '7c3e9f1a-0000-4000-8000-000000000000';
    expect(anonymousLabel(id, true)).toBe(anonymousLabel(id, true));
    expect(anonymousLabel(id, true)).toMatch(/^Guest [0-9A-F]{4}$/);
    expect(anonymousLabel(id, false)).toMatch(/^Archer [0-9A-F]{4}$/);
    expect(anonymousLabel(id, true)).not.toContain('7c3e');
  });
});
