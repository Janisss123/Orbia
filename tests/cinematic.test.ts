import { describe, expect, it } from 'vitest';
import { FLIGHT_WORLD, IMPACT_ZOOM_HIT, IMPACT_ZOOM_MISS, flightCamPath, impactFraming, projectFlight } from '@/game/flight';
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



describe('arrow-cam flight', () => {
  const { D, TY, START_R, START_Y, CX } = FLIGHT_WORLD;
  for (const z of [IMPACT_ZOOM_HIT, IMPACT_ZOOM_MISS]) {
    it(`starts on the aim framing and ends exactly on the impact framing (zoom ${z})`, () => {
      const end = impactFraming(z);
      const path = flightCamPath(end);
      const a = projectFlight(path.at(0), 0, TY, D);
      expect(a.x).toBeCloseTo(CX, 6);
      expect(a.y).toBeCloseTo(START_Y, 6);
      expect(a.k).toBeCloseTo(START_R, 6);
      const b = projectFlight(path.at(1), 0, TY, D);
      expect(b.x).toBeCloseTo(end.x, 6);
      expect(b.y).toBeCloseTo(end.y, 6);
      expect(b.k).toBeCloseTo(end.r, 6);
    });
  }

  it('moves the camera forward the whole way and grows the target monotonically', () => {
    const path = flightCamPath(impactFraming(IMPACT_ZOOM_HIT));
    let prevZ = -Infinity;
    let prevR = 0;
    for (let i = 0; i <= 100; i++) {
      const c = path.at(i / 100);
      expect(c.z).toBeGreaterThan(prevZ);
      const r = projectFlight(c, 0, TY, D).k;
      expect(r).toBeGreaterThan(prevR);
      prevZ = c.z;
      prevR = r;
    }
  });

  it('lands every arrow on its scored spot at the end of the flight', () => {
    for (let i = 0; i < 300; i++) {
      const s = scoreAnswer({ answer: 500 }, 500 * (0.1 + (i % 50) / 20));
      const L = landingFor({ ...s, questionId: `f${i}`, index: i % 7 }, '2026-12-02');
      const end = impactFraming(L.hit ? IMPACT_ZOOM_HIT : IMPACT_ZOOM_MISS);
      const cam = flightCamPath(end).at(1);
      // the landing point on the target plane (world y is up; landing uy is screen-down)
      const p = projectFlight(cam, L.ux, TY - L.uy, D);
      expect(p.x).toBeCloseTo(end.x + L.ux * end.r, 6);
      expect(p.y).toBeCloseTo(end.y + L.uy * end.r, 6);
    }
  });
});
