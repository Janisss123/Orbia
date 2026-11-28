import { describe, expect, it } from 'vitest';
import { IMPACT_ZOOM_HIT, IMPACT_ZOOM_MISS, impactFraming } from '@/game/flight';
import { landingFor } from '@/game/landing';
import { SCENE_H, SCENE_W, TARGET } from '@/art/sprites';
import { scoreAnswer } from '@core/scoring.ts';

/** Screen position of a world point under a zoomed, clamped camera. */
function toScreen(wx: number, wy: number, zoom: number) {
  const f = impactFraming(zoom);
  return { x: (wx - f.left) * zoom, y: (wy - f.top) * zoom };
}

describe('cinematic framing', () => {
  it('ends the chase exactly where the close-up puts the target', () => {
    for (const z of [IMPACT_ZOOM_HIT, IMPACT_ZOOM_MISS]) {
      const f = impactFraming(z);
      const s = toScreen(TARGET.x, TARGET.y, z);
      expect(f.x).toBeCloseTo(s.x, 9);
      expect(f.y).toBeCloseTo(s.y, 9);
      expect(f.r).toBeCloseTo(TARGET.R * z, 9);
    }
  });

  it('puts every arrow at the same screen point before and after the cut', () => {
    for (let i = 0; i < 400; i++) {
      const answer = 100 + i;
      const guess = answer * (0.2 + (i % 40) / 20);
      const s = scoreAnswer({ answer }, guess);
      const L = landingFor({ ...s, questionId: `q${i}`, index: i % 7 }, '2026-12-01');
      const z = L.hit ? IMPACT_ZOOM_HIT : IMPACT_ZOOM_MISS;
      const f = impactFraming(z);
      // first-person end frame: target centre + offset scaled by the on-screen radius
      const pov = { x: f.x + L.ux * f.r, y: f.y + L.uy * f.r };
      // close-up: the real world landing point through the zoomed camera
      const real = toScreen(TARGET.x + L.ux * TARGET.R, TARGET.y + L.uy * TARGET.R, z);
      expect(pov.x).toBeCloseTo(real.x, 6);
      expect(pov.y).toBeCloseTo(real.y, 6);
      // and it is visible on screen
      expect(real.x).toBeGreaterThanOrEqual(0);
      expect(real.x).toBeLessThanOrEqual(SCENE_W);
      expect(real.y).toBeGreaterThanOrEqual(0);
      expect(real.y).toBeLessThanOrEqual(SCENE_H);
    }
  });

  it('keeps the camera inside the scene', () => {
    for (const z of [1, 1.2, IMPACT_ZOOM_HIT, 2.3]) {
      const f = impactFraming(z);
      expect(f.left).toBeGreaterThanOrEqual(0);
      expect(f.top).toBeGreaterThanOrEqual(0);
      expect(f.left + SCENE_W / z).toBeLessThanOrEqual(SCENE_W + 1e-9);
      expect(f.top + SCENE_H / z).toBeLessThanOrEqual(SCENE_H + 1e-9);
    }
  });
});
