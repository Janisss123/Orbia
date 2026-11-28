import { ARROW_W, BOW_GRIP, BOW_POS, BOW_TIPS, SCENE_H, SCENE_W, TARGET } from '@/art/sprites';

export const DRAW_PULL = 13;
export const TOP_TIP = { x: BOW_POS.x + BOW_TIPS.top.x, y: BOW_POS.y + BOW_TIPS.top.y };
export const BOTTOM_TIP = { x: BOW_POS.x + BOW_TIPS.bottom.x, y: BOW_POS.y + BOW_TIPS.bottom.y };
export const STRING_REST_X = Math.round((TOP_TIP.x + BOTTOM_TIP.x) / 2);
export const NOCK_Y = BOW_POS.y + BOW_GRIP.y;

/** Quadratic arc from the drawn arrow tip to a target point (scene pixels). */
export function flightPath(tx: number, ty: number) {
  const sx = STRING_REST_X - DRAW_PULL + ARROW_W;
  const sy = NOCK_Y;
  const dist = Math.hypot(tx - sx, ty - sy);
  const arc = 10 + dist * 0.14;
  const cx = (sx + tx) / 2;
  const cy = Math.min(sy, ty) - arc;
  return {
    dist,
    point: (t: number) => ({
      x: (1 - t) ** 2 * sx + 2 * (1 - t) * t * cx + t * t * tx,
      y: (1 - t) ** 2 * sy + 2 * (1 - t) * t * cy + t * t * ty,
    }),
    derivative: (t: number) => ({
      x: 2 * (1 - t) * (cx - sx) + 2 * t * (tx - cx),
      y: 2 * (1 - t) * (cy - sy) + 2 * t * (ty - cy),
    }),
  };
}

/** Angle an arrow has when it arrives at (tx, ty). */
export function arrivalAngle(tx: number, ty: number): number {
  const d = flightPath(tx, ty).derivative(1);
  return Math.atan2(d.y, d.x);
}

/** Camera zoom for the impact close-up: tight on hits, wide enough to see a miss. */
export const IMPACT_ZOOM_HIT = 1.55;
export const IMPACT_ZOOM_MISS = 1;

/**
 * Where the real target will sit on screen once the camera is zoomed onto it
 * and clamped to the scene bounds. The first-person chase ends on exactly this
 * framing so the cut to the impact close-up is seamless.
 */
export function impactFraming(zoom: number) {
  const viewW = SCENE_W / zoom;
  const viewH = SCENE_H / zoom;
  const left = Math.min(Math.max(TARGET.x - viewW / 2, 0), SCENE_W - viewW);
  const top = Math.min(Math.max(TARGET.y - viewH / 2, 0), SCENE_H - viewH);
  return { x: (TARGET.x - left) * zoom, y: (TARGET.y - top) * zoom, r: TARGET.R * zoom, left, top };
}

// ─────────────────────────── Arrow-cam projection ───────────────────────────
/** Pinhole camera for the flight: world units, target radius 1 at (0, TY, D). */
export const FLIGHT_WORLD = { F: 120, D: 14, TY: 1.6, HORIZON: 80, CX: SCENE_W / 2, START_R: 11, START_Y: 70 };

export interface FlightCam {
  x: number;
  y: number;
  z: number;
}

export function projectFlight(cam: FlightCam, x: number, y: number, z: number) {
  const { F, HORIZON, CX } = FLIGHT_WORLD;
  const dz = z - cam.z;
  return { x: CX + ((x - cam.x) * F) / dz, y: HORIZON - ((y - cam.y) * F) / dz, k: F / dz, dz };
}

/**
 * The camera path for one flight. It starts on the first-person aim framing
 * (small target above the horizon) and ends exactly on `end` — the framing the
 * impact close-up uses — so the cut is seamless.
 */
export function flightCamPath(end: { x: number; y: number; r: number }) {
  const { F, D, TY, HORIZON, CX, START_R, START_Y } = FLIGHT_WORLD;
  const dz0 = F / START_R;
  const c0 = { x: 0, y: TY - (HORIZON - START_Y) / START_R, z: D - dz0 };
  const dz1 = F / end.r;
  const c1 = { x: -(end.x - CX) * (dz1 / F), y: TY + (end.y - HORIZON) * (dz1 / F), z: D - dz1 };
  const at = (t: number): FlightCam => {
    // fast launch, steady cruise, a short brake as the target fills the frame
    const ez = 0.55 * t + 0.45 * (1 - (1 - t) ** 2);
    const s = t * t * (3 - 2 * t);
    return {
      x: c0.x + (c1.x - c0.x) * s,
      y: c0.y + (c1.y - c0.y) * s + Math.sin(t * Math.PI * 3) * 0.03 * (1 - t),
      z: c0.z + (c1.z - c0.z) * ez,
    };
  };
  return { start: c0, end: c1, at };
}
