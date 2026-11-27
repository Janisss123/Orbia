import { describe, expect, it } from 'vitest';
import { scoreTier } from '@/lib/tiers';

describe('score tiers', () => {
  it('derives a title from the score alone', () => {
    expect(scoreTier(7000)).toBe('Perfect Round');
    expect(scoreTier(5500)).toBe('Master Archer');
    expect(scoreTier(4000)).toBe('Sharpshooter');
    expect(scoreTier(2500)).toBe('Steady Aim');
    expect(scoreTier(1000)).toBe('Apprentice');
    expect(scoreTier(750)).toBe('Rough Day');
    expect(scoreTier(0)).toBe('Rough Day');
  });
});
