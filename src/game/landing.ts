import { CURRENT_SCORING_VERSION, SCORING_VERSIONS } from '@core/scoring.ts';
import { hashUnit } from '@core/hash.ts';
import type { ResultCategory } from '@core/types.ts';

/**
 * Target geometry in units of the scoring radius R (outer edge of the green ring = 1).
 * The straw rim (1.0–1.1) is decorative and never used for landings.
 */
export const RING_EDGES = { gold: 0.2, purple: 0.45, red: 0.7, green: 1.0, rim: 1.1 } as const;

/**
 * Landing bands, padded away from ring borders so an arrow is never ambiguous.
 * Radius grows monotonically with the normalised error, both within a band and
 * across bands, so a less accurate answer can never land closer to the centre.
 */
export const LANDING_BANDS: Record<ResultCategory, [number, number]> = {
  bullseye: [0, 0.07],
  extremely_close: [0.25, 0.41],
  close: [0.5, 0.66],
  far_away: [0.75, 0.95],
  completely_wrong: [1.22, 1.58],
};

export function landingRadius(result: ResultCategory, error: number, key: string, version = CURRENT_SCORING_VERSION): number {
  const t = SCORING_VERSIONS[version] ?? SCORING_VERSIONS[CURRENT_SCORING_VERSION];
  const lerp = (band: [number, number], f: number) => band[0] + (band[1] - band[0]) * Math.min(1, Math.max(0, f));
  switch (result) {
    case 'bullseye':
      return lerp(LANDING_BANDS.bullseye, hashUnit(`r|${key}`));
    case 'extremely_close':
      return lerp(LANDING_BANDS.extremely_close, error / t.extremelyClose);
    case 'close':
      return lerp(LANDING_BANDS.close, (error - t.extremelyClose) / (t.close - t.extremelyClose));
    case 'far_away':
      return lerp(LANDING_BANDS.far_away, (error - t.close) / (t.farAway - t.close));
    case 'completely_wrong':
      return lerp(LANDING_BANDS.completely_wrong, Math.log10(Math.max(error, t.farAway) / t.farAway) / 1.5);
  }
}

/** Angle (radians) — spread with the golden angle so seven arrows don't stack. */
export function landingAngle(key: string, index: number, hit = true): number {
  if (!hit) {
    // Misses land on the archer's side of the target (100°–260°, y pointing down),
    // so a missed arrow never appears to pass across the target face.
    // one slot per question index, jittered within the slot, so misses never stack
    const f = (index + 0.15 + hashUnit(`a|${key}`) * 0.7) / 7;
    return ((100 + f * 160) * Math.PI) / 180;
  }
  const golden = 2.399963229728653;
  return (hashUnit(`a|${key}`) * 0.9 + index * golden) % (Math.PI * 2);
}

export interface Landing {
  r: number;
  angle: number;
  /** Unit offsets from the target centre (multiply by R in pixels). */
  ux: number;
  uy: number;
  hit: boolean;
}

export function landingFor(
  shot: { result: ResultCategory; error: number; questionId: string; index: number },
  date: string,
  version = CURRENT_SCORING_VERSION,
): Landing {
  const key = `${date}|${shot.questionId}`;
  const r = landingRadius(shot.result, shot.error, key, version);
  const angle = landingAngle(key, shot.index, shot.result !== 'completely_wrong');
  return { r, angle, ux: Math.cos(angle) * r, uy: Math.sin(angle) * r, hit: shot.result !== 'completely_wrong' };
}
