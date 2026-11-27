/** A title earned from the score itself — never from invented data. */
export function scoreTier(score: number): string {
  if (score >= 7000) return 'Perfect Round';
  if (score >= 5500) return 'Master Archer';
  if (score >= 4000) return 'Sharpshooter';
  if (score >= 2500) return 'Steady Aim';
  if (score >= 1000) return 'Apprentice';
  return 'Rough Day';
}
