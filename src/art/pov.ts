// First-person ("through the archer's eyes") pixel art for the cinematic shot.
// Everything is 2D: two parallax rasters that scale around the vanishing point,
// a foreground bow and hands, and sprites for the arrow seen from behind.
import { C } from './palette';
import { bayer, disc, noise, outline, px, raster, rect, type Raster } from './pixel';

export const POV_W = 240;
export const POV_H = 160;
/** Vanishing point / horizon. The distant target sits just above it. */
export const POV_VP = { x: 120, y: 82 };
export const POV_TARGET = { x: 120, y: 70, r: 11 };

const SKIN = '#f2c9a0';
const SKIN_DARK = '#d9a27a';

/** Far layer: sky, sun, mountains. Transparent below the horizon. */
export function drawPovFar(): Raster {
  const r = raster(POV_W, POV_H);
  const bands = [
    { y: 0, c: C.skyTop },
    { y: 24, c: C.skyMid },
    { y: 48, c: C.skyLow },
    { y: 66, c: C.skyHorizon },
  ];
  for (let y = 0; y < POV_VP.y + 4; y++)
    for (let x = 0; x < POV_W; x++) {
      let i = 0;
      while (i < bands.length - 1 && y >= bands[i + 1].y) i++;
      let col: string = bands[i].c;
      if (i < bands.length - 1) {
        const t = (y - (bands[i + 1].y - 6)) / 6;
        if (t > 0 && t > bayer(x, y)) col = bands[i + 1].c;
      }
      px(r, x, y, col);
    }
  // sun low on the left
  for (let y = 10; y < 44; y++)
    for (let x = 22; x < 62; x++) {
      const d = Math.hypot(x - 42, y - 26);
      if (d < 7) px(r, x, y, d < 5.5 ? C.sun : C.goldLight);
      else if (d < 14 && (14 - d) / 7 > bayer(x, y) + 0.35) px(r, x, y, '#fdf3d6');
    }
  // two mountain ridges
  const ridge = (x: number, seed: number, base: number, amp: number) =>
    base - amp * (0.55 * Math.sin(x * 0.04 + seed) + 0.3 * Math.sin(x * 0.1 + seed * 2) + 0.15 * Math.sin(x * 0.21 + seed * 3));
  for (let x = 0; x < POV_W; x++) {
    const top = Math.round(ridge(x, 2.1, 70, 12));
    for (let y = top; y < POV_VP.y + 4; y++) px(r, x, y, y < top + 2 && top < 62 ? C.snow : C.mountainFar);
    const top2 = Math.round(ridge(x, 5.3, 78, 6));
    for (let y = top2; y < POV_VP.y + 4; y++) px(r, x, y, C.mountainNear);
  }
  return r;
}

/** Near layer: hills, fence, a perspective field rushing toward the viewer, bunting. */
export function drawPovNear(): Raster {
  const r = raster(POV_W, POV_H);
  const H = POV_VP.y;
  // hills & tree line hugging the horizon
  for (let x = 0; x < POV_W; x++) {
    const top = Math.round(H - 4 - 3 * Math.sin(x * 0.05 + 1) - 2 * Math.sin(x * 0.13));
    for (let y = top; y <= H; y++) px(r, x, y, y === top ? C.hillFar : C.hillNear);
  }
  for (let i = 0; i < 30; i++) {
    const tx = Math.round(noise(i, 21) * POV_W);
    if (Math.abs(tx - POV_VP.x) < 16) continue;
    disc(r, tx, H - 3, 2 + noise(i, 22) * 2, C.hillDark);
  }
  // perspective field: lanes converge on the vanishing point, bands widen toward us
  for (let y = H + 1; y < POV_H; y++) {
    const depth = 60 / (y - H);
    for (let x = 0; x < POV_W; x++) {
      const wx = (x - POV_VP.x) * depth;
      const lane = Math.floor(wx / 26) & 1;
      const band = Math.floor(depth * 3) & 1;
      let col: string = lane ^ band ? C.grass : C.grassLight;
      if (y < H + 3 && bayer(x, y) > 0.5) col = C.grassDark;
      if (Math.abs(wx) < 1.2 && depth < 12) col = C.sand; // the shooting lane's centre line
      px(r, x, y, col);
    }
  }
  // grass tufts — larger near the viewer
  for (let i = 0; i < 70; i++) {
    const y = H + 4 + Math.floor(noise(i, 31) * (POV_H - H - 4));
    const x = Math.floor(noise(i, 32) * POV_W);
    const s = Math.max(1, Math.round((y - H) / 26));
    rect(r, x, y - s, 1, s, C.grassDeep);
    rect(r, x + 1, y - s - 1, 1, s + 1, C.grassDark);
  }
  // fence on both sides of the range
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const depth = 1 + k * 1.6;
      const y = Math.round(H + 60 / (depth * 8));
      const x = Math.round(POV_VP.x + side * (34 + 120 / depth));
      const h = Math.max(2, Math.round(10 / depth));
      rect(r, x, y - h, Math.max(1, Math.round(3 / depth)), h, C.woodDark);
    }
  }
  // bunting overhead, close to the viewer
  for (let x = 0; x < POV_W; x++) px(r, x, Math.round(6 + 9 * Math.sin((x / POV_W) * Math.PI)), C.inkSoft);
  const flags = [C.gold, C.purple, C.red, C.green, C.coral, C.blue];
  for (let i = 0, x = 4; x < POV_W - 6; x += 15, i++) {
    const y0 = Math.round(6 + 9 * Math.sin(((x + 4) / POV_W) * Math.PI)) + 1;
    for (let k = 0; k < 9; k++) {
      const w = Math.max(0, 8 - k);
      for (let j = 0; j < w; j++) px(r, x + Math.floor((8 - w) / 2) + j, y0 + k, flags[i % flags.length]);
    }
  }
  return r;
}

/** Foreground bow seen from behind, held in the left fist. Grip centre ≈ (FP_GRIP). */
export const FP_BOW_W = 44;
export const FP_BOW_H = 158;
export const FP_BOW_POS = { x: 74, y: 1 }; // top-left on screen
export function fpBowX(y: number): number {
  const t = (y - FP_BOW_H / 2) / (FP_BOW_H / 2 - 2);
  const a = Math.abs(t);
  let x = 26 - 16 * a * a;
  if (a > 0.86) x += (a - 0.86) * 60; // recurved tips curl toward the target
  return x;
}
export const FP_TIPS = {
  top: { x: FP_BOW_POS.x + fpBowX(3) + 1, y: FP_BOW_POS.y + 3 },
  bottom: { x: FP_BOW_POS.x + fpBowX(FP_BOW_H - 4) + 1, y: FP_BOW_POS.y + FP_BOW_H - 4 },
};
export const FP_GRIP = { x: FP_BOW_POS.x + fpBowX(FP_BOW_H / 2) + 3, y: FP_BOW_POS.y + FP_BOW_H / 2 };

export function drawFpBow(): Raster {
  const r = raster(FP_BOW_W, FP_BOW_H);
  for (let y = 2; y < FP_BOW_H - 2; y++) {
    const t = Math.abs((y - FP_BOW_H / 2) / (FP_BOW_H / 2 - 2));
    const x = fpBowX(y);
    const w = t < 0.16 ? 7 : Math.max(2, Math.round(6 - t * 4));
    for (let k = 0; k < w; k++) {
      const col = k === 0 ? C.woodLight : k >= w - 1 ? C.woodDark : (y + k) % 9 === 0 ? C.woodDark : C.wood;
      px(r, x + k, y, col);
    }
  }
  // gold tips and string grooves
  for (const y of [2, 3, 4, FP_BOW_H - 5, FP_BOW_H - 4, FP_BOW_H - 3]) {
    const x = fpBowX(y);
    px(r, x, y, C.goldLight);
    px(r, x + 1, y, C.gold);
    px(r, x + 2, y, C.goldDark);
  }
  outline(r, C.ink);
  // purple grip wrap with gold bands
  for (let y = FP_BOW_H / 2 - 12; y < FP_BOW_H / 2 + 12; y++) {
    const x = fpBowX(y);
    const band = (y - (FP_BOW_H / 2 - 12)) % 8 === 0;
    rect(r, x - 1, y, 9, 1, band ? C.gold : (y & 1) === 0 ? C.purple : C.purpleDark);
  }
  return r;
}

/** Left fist wrapped around the grip (drawn over the bow). */
export function drawFpFist(): Raster {
  const r = raster(20, 22);
  for (let y = 2; y < 20; y++)
    for (let x = 1; x < 18; x++) {
      const e = ((x - 9) / 8.5) ** 2 + ((y - 11) / 9) ** 2;
      if (e > 1) continue;
      let col = SKIN;
      if (x > 12 || y > 16) col = SKIN_DARK;
      if (x < 5 && y < 9) col = '#f8dcbc';
      px(r, x, y, col);
    }
  // knuckle creases
  for (const y of [6, 10, 14]) rect(r, 3, y, 8, 1, SKIN_DARK);
  outline(r, C.ink);
  return r;
}

/** Right hand pinching the string at the nock. */
export function drawFpHand(): Raster {
  const r = raster(18, 16);
  for (let y = 1; y < 15; y++)
    for (let x = 1; x < 17; x++) {
      const e = ((x - 9) / 8) ** 2 + ((y - 8) / 7) ** 2;
      if (e > 1) continue;
      px(r, x, y, y > 10 || x > 13 ? SKIN_DARK : SKIN);
    }
  rect(r, 2, 6, 6, 1, SKIN_DARK);
  rect(r, 2, 9, 6, 1, SKIN_DARK);
  rect(r, 10, 3, 4, 2, C.woodDark); // leather finger tab
  outline(r, C.ink);
  return r;
}

/** An arrow seen from directly behind: three coral vanes around the nock. */
export function drawArrowBack(): Raster {
  const r = raster(17, 17);
  const cx = 8;
  const cy = 8;
  for (const a of [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6]) {
    for (let k = 1; k <= 7; k++) {
      const x = Math.round(cx + Math.cos(a) * k);
      const y = Math.round(cy + Math.sin(a) * k);
      px(r, x, y, k > 5 ? C.coralDark : C.coral);
      px(r, x + (Math.abs(Math.cos(a)) < 0.5 ? 1 : 0), y + (Math.abs(Math.cos(a)) < 0.5 ? 0 : 1), C.redLight);
    }
  }
  disc(r, cx, cy, 2, C.woodLight);
  px(r, cx, cy, C.purple);
  outline(r, C.ink);
  return r;
}
