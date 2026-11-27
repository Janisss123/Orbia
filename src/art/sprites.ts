import { C, RESULT_COLORS, type ResultKey } from './palette';
import { bayer, disc, line, noise, outline, px, raster, rect, type Raster } from './pixel';
import { RING_EDGES } from '@/game/landing';

const RING_COLORS: { edge: number; c: { base: string; light: string; dark: string } }[] = [
  { edge: RING_EDGES.gold, c: RESULT_COLORS.bullseye },
  { edge: RING_EDGES.purple, c: RESULT_COLORS.extremely_close },
  { edge: RING_EDGES.red, c: RESULT_COLORS.close },
  { edge: RING_EDGES.green, c: RESULT_COLORS.far_away },
];

/**
 * The ORBIA target — four category rings on a straw boss with an ink rim and
 * eight compass notches. `R` is the scoring radius in pixels.
 * Returns a raster whose centre is the exact bullseye.
 */
export function drawTarget(R: number): Raster {
  const outer = R * RING_EDGES.rim;
  const size = Math.ceil(outer * 2 + 4);
  const r = raster(size, size);
  const cx = size / 2;
  const cy = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const d = dist / R;
      if (dist > outer + 1.2) continue;
      // light from the upper-left
      const light = dist === 0 ? 0 : (-dx * 0.7 - dy * 0.7) / dist;
      const shade = light * (0.35 + 0.65 * Math.min(1, d)) * 0.5 + 0.5 + (bayer(x, y) - 0.5) * 0.28;
      if (dist > outer) {
        px(r, x, y, C.ink);
        continue;
      }
      if (d > RING_EDGES.green) {
        // straw rim with fibres and compass notches
        const ang = Math.atan2(dy, dx);
        const notch = Math.abs(((ang / (Math.PI / 4)) % 1 + 1) % 1 - 0.5) > 0.46;
        const fib = noise(Math.round(ang * 60), Math.round(dist), 3);
        let col: string = fib > 0.62 ? C.strawDark : C.straw;
        if (shade > 0.72) col = C.cream;
        else if (shade < 0.26) col = C.strawDark;
        if (notch && dist > R + 1) col = C.inkSoft;
        if (dist <= R + 0.9) col = C.ink; // crisp line between face and rim
        px(r, x, y, col);
        continue;
      }
      const ringIdx = RING_COLORS.findIndex((ring) => d <= ring.edge);
      const ring = RING_COLORS[ringIdx];
      // thin separator line on the outer edge of every inner ring
      if (ringIdx < RING_COLORS.length - 1 && dist > ring.edge * R - 0.9) {
        px(r, x, y, RING_COLORS[ringIdx + 1].c.dark);
        continue;
      }
      let col = ring.c.base;
      if (shade > 0.74) col = ring.c.light;
      else if (shade < 0.27) col = ring.c.dark;
      px(r, x, y, col);
    }
  }
  // tiny ink cross at the exact centre + specular glint on the gold
  px(r, cx - 1, cy - 1, C.goldDark);
  px(r, cx, cy, C.goldDark);
  px(r, cx - 1, cy, C.goldDark);
  px(r, cx, cy - 1, C.goldDark);
  const g = Math.max(2, Math.round(R * 0.09));
  px(r, cx - g - 1, cy - g, C.white);
  px(r, cx - g, cy - g - 1, C.white);
  px(r, cx - g, cy - g, C.white);
  return r;
}

/** Arrow pointing right. Tip at the right edge, vertical centre row = 3. */
export const ARROW_W = 23;
export const ARROW_H = 7;
export const ARROW_HEAD = 5; // pixels hidden when embedded (the head is inside the target)
/** Horizontal origin that puts the target entry point exactly on the landing spot. */
export const ARROW_ENTRY_ORIGIN = (ARROW_W - ARROW_HEAD) / ARROW_W;

export function drawArrow(): Raster {
  const r = raster(ARROW_W, ARROW_H);
  const tipX = ARROW_W - 1;
  // shaft: light wood with an ink outline so it reads on every ring colour
  for (let x = 2; x < tipX - 4; x++) {
    px(r, x, 2, C.ink);
    px(r, x, 3, x % 5 === 0 ? C.wood : C.woodLight);
    px(r, x, 4, C.ink);
  }
  // steel head
  const hx = tipX - 4;
  px(r, hx, 1, C.ink);
  px(r, hx, 5, C.ink);
  px(r, hx, 2, C.steelDark);
  px(r, hx, 3, C.steel);
  px(r, hx, 4, C.steelDark);
  px(r, hx + 1, 2, C.steelLight);
  px(r, hx + 1, 3, C.steel);
  px(r, hx + 1, 4, C.steelDark);
  px(r, hx + 2, 2, C.ink);
  px(r, hx + 2, 3, C.steelLight);
  px(r, hx + 2, 4, C.ink);
  px(r, hx + 3, 3, C.steel);
  px(r, hx + 3, 2, C.ink);
  px(r, hx + 3, 4, C.ink);
  px(r, tipX, 3, C.ink);
  // fletching: two coral vanes
  for (let i = 0; i < 6; i++) {
    const h = i < 5 ? 2 : 1;
    for (let k = 1; k <= h; k++) {
      const col = k === h ? C.coral : C.redLight;
      px(r, 1 + i, 3 - k - 0, i === 0 ? C.coralDark : col);
      px(r, 1 + i, 3 + k, i === 0 ? C.coralDark : col);
    }
  }
  for (let i = 0; i < 6; i++) {
    px(r, 1 + i, 0, C.ink);
    px(r, 1 + i, 6, C.ink);
  }
  px(r, 0, 2, C.ink);
  px(r, 0, 4, C.ink);
  px(r, 0, 3, C.purple); // nock
  return r;
}

/** Side-view recurve bow: grip on the right, string side on the left. */
export const BOW_W = 16;
export const BOW_H = 50;
export function bowLimbX(y: number): number {
  const t = (y - BOW_H / 2) / (BOW_H / 2 - 1);
  const a = Math.abs(t);
  let x = 10 - 7.5 * a * a;
  if (a > 0.82) x += (a - 0.82) * 22; // recurved tips
  return x;
}
export function drawBow(): Raster {
  const r = raster(BOW_W, BOW_H);
  for (let y = 1; y < BOW_H - 1; y++) {
    const t = Math.abs((y - BOW_H / 2) / (BOW_H / 2 - 1));
    const x = bowLimbX(y);
    const thick = t < 0.18 ? 3 : t < 0.6 ? 2 : 1.6;
    for (let k = 0; k < thick; k++) {
      const col = k === 0 ? C.woodLight : k === 1 ? C.wood : C.woodDark;
      px(r, x + k, y, col);
    }
    if (t < 0.16) {
      // purple grip wrap with gold bands
      const band = Math.abs(y - BOW_H / 2) === 4;
      rect(r, x - 1, y, 4, 1, band ? C.gold : (y & 1) === 0 ? C.purple : C.purpleDark);
    }
  }
  // gold tip caps
  for (const y of [1, 2, BOW_H - 3, BOW_H - 2]) px(r, bowLimbX(y) + 1, y, C.gold);
  outline(r, C.ink);
  return r;
}
/** Where the string attaches (sprite-local coordinates). */
export const BOW_TIPS = { top: { x: bowLimbX(2) + 0.5, y: 2 }, bottom: { x: bowLimbX(BOW_H - 3) + 0.5, y: BOW_H - 3 } };
export const BOW_GRIP = { x: bowLimbX(BOW_H / 2), y: BOW_H / 2 };

export function drawCloud(w: number, h: number, seed: number): Raster {
  const r = raster(w, h);
  const blobs: [number, number, number][] = [];
  const n = 3 + Math.floor(noise(seed, 1) * 3);
  for (let i = 0; i < n; i++) {
    const bx = w * (0.18 + (0.64 * i) / Math.max(1, n - 1));
    const br = h * (0.28 + noise(seed, i + 7) * 0.22);
    blobs.push([bx, h - br - 1, br]);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let inside = false;
      for (const [bx, by, br] of blobs) if ((x + 0.5 - bx) ** 2 + (y + 0.5 - by) ** 2 <= br * br) inside = true;
      if (!inside || y > h - 2) continue;
      const shadow = y > h * 0.66 + (bayer(x, y) - 0.5) * 3;
      px(r, x, y, shadow ? '#dfe9f4' : C.white);
    }
  return r;
}

export function drawBird(frame: 0 | 1): Raster {
  const r = raster(7, 4);
  const pts = frame === 0 ? [[0, 0], [1, 1], [2, 2], [3, 2], [4, 2], [5, 1], [6, 0]] : [[0, 2], [1, 1], [2, 1], [3, 2], [4, 1], [5, 1], [6, 2]];
  for (const [x, y] of pts) px(r, x, y, C.inkSoft);
  return r;
}

/** Square particle in a category colour (2×2 with a highlight pixel). */
export function drawParticle(key: ResultKey | 'white' | 'dust'): Raster {
  const r = raster(2, 2);
  if (key === 'white') {
    rect(r, 0, 0, 2, 2, C.white);
    return r;
  }
  if (key === 'dust') {
    rect(r, 0, 0, 2, 2, C.sandDark);
    px(r, 0, 0, C.sand);
    return r;
  }
  const c = RESULT_COLORS[key];
  rect(r, 0, 0, 2, 2, c.base);
  px(r, 0, 0, c.light);
  return r;
}

export function drawSparkle(): Raster {
  const r = raster(5, 5);
  px(r, 2, 0, C.goldLight);
  px(r, 2, 4, C.goldLight);
  px(r, 0, 2, C.goldLight);
  px(r, 4, 2, C.goldLight);
  rect(r, 1, 2, 3, 1, C.white);
  rect(r, 2, 1, 1, 3, C.white);
  return r;
}

/** Soft radial glow (dithered) used behind a bullseye. */
export function drawGlow(radius: number, color: string): Raster {
  const s = radius * 2;
  const r = raster(s, s);
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const d = Math.hypot(x + 0.5 - radius, y + 0.5 - radius) / radius;
      if (d < 1 && 1 - d > bayer(x, y) * 1.15) px(r, x, y, color);
    }
  return r;
}

// ───────────────────────────── Scene layout ─────────────────────────────
export const SCENE_W = 240;
export const SCENE_H = 160;
export const GROUND_Y = 112;
export const TARGET = { x: 174, y: 70, R: 44 };
export const BOW_POS = { x: 30, y: 78 }; // top-left of bow sprite

/** Static backdrop: sky, sun, mountains, hills, trees, field, stand, quiver. */
export function drawBackdrop(): Raster {
  const W = SCENE_W;
  const H = SCENE_H;
  const r = raster(W, H);
  // sky bands with dithered transitions
  const bands = [
    { y: 0, c: C.skyTop },
    { y: 26, c: C.skyMid },
    { y: 54, c: C.skyLow },
    { y: 80, c: C.skyHorizon },
  ];
  for (let y = 0; y < GROUND_Y; y++) {
    for (let x = 0; x < W; x++) {
      let i = 0;
      while (i < bands.length - 1 && y >= bands[i + 1].y) i++;
      let col: string = bands[i].c;
      if (i < bands.length - 1) {
        const next = bands[i + 1];
        const t = (y - (next.y - 6)) / 6;
        if (t > 0 && t > bayer(x, y)) col = next.c;
      }
      px(r, x, y, col);
    }
  }
  // sun with halo
  const sun = { x: 56, y: 30 };
  for (let y = sun.y - 16; y <= sun.y + 16; y++)
    for (let x = sun.x - 16; x <= sun.x + 16; x++) {
      const d = Math.hypot(x + 0.5 - sun.x, y + 0.5 - sun.y);
      if (d < 8) px(r, x, y, d < 6.5 ? C.sun : C.goldLight);
      else if (d < 15 && (15 - d) / 7 > bayer(x, y) + 0.35) px(r, x, y, '#fdf3d6');
    }
  // soft god-rays fanning from the sun
  for (let y = 0; y < 84; y++)
    for (let x = 0; x < W; x++) {
      const a = Math.atan2(y - sun.y, x - sun.x);
      const d = Math.hypot(x - sun.x, y - sun.y);
      if (d < 18 || d > 95) continue;
      const band = Math.sin(a * 9 + 0.6);
      if (band > 0.9 && bayer(x, y) > 0.62 + d / 260) px(r, x, y, '#fbf1da');
    }
  // far mountains
  const ridge = (x: number, seed: number, base: number, amp: number) =>
    base -
    amp * (0.55 * Math.sin(x * 0.045 + seed) + 0.3 * Math.sin(x * 0.11 + seed * 2) + 0.15 * Math.sin(x * 0.23 + seed * 3));
  for (let x = 0; x < W; x++) {
    const top = Math.round(ridge(x, 1.3, 80, 14));
    const slope = ridge(x + 1, 1.3, 80, 14) - ridge(x, 1.3, 80, 14);
    for (let y = top; y < GROUND_Y; y++) {
      let col: string = C.mountainFar;
      if (y < top + 3 && top < 70) col = C.snow;
      else if (slope > 0.15 && bayer(x, y) > 0.45) col = C.mountainFarDark; // shaded east faces
      px(r, x, y, col);
    }
  }
  for (let x = 0; x < W; x++) {
    const top = Math.round(ridge(x, 4.1, 90, 9));
    for (let y = top; y < GROUND_Y; y++) px(r, x, y, y < top + 2 && top < 83 ? C.snow : C.mountainNear);
  }
  // rolling hills
  for (let x = 0; x < W; x++) {
    const top = Math.round(98 - 5 * Math.sin(x * 0.03 + 0.8) - 2 * Math.sin(x * 0.09));
    for (let y = top; y < GROUND_Y; y++) px(r, x, y, y === top ? C.hillFar : y < top + 3 && bayer(x, y) > 0.5 ? C.hillFar : C.hillNear);
  }
  // tree line
  for (let i = 0; i < 26; i++) {
    const tx = Math.round(noise(i, 2) * W);
    if (tx > 140 && tx < 210) continue; // keep the target silhouette clean
    const ty = 104 + Math.round(noise(i, 5) * 4);
    const tr = 3 + Math.round(noise(i, 9) * 3);
    disc(r, tx, ty, tr, C.hillDark);
    disc(r, tx - 1, ty - 1, tr - 1.5, C.grassDark);
    px(r, tx - 2, ty - tr + 2, C.grass);
  }
  // range fence
  for (let x = 0; x < W; x++) {
    if (x > 128 && x < 222) continue; // behind the target
    px(r, x, 106, C.woodDark);
    px(r, x, 109, C.woodDark);
    if (x % 2 === 0) px(r, x, 105, C.woodLight);
  }
  for (let x = 4; x < W; x += 13) {
    if (x > 124 && x < 222) continue;
    rect(r, x, 103, 2, 9, C.woodDark);
    px(r, x, 103, C.woodLight);
  }
  // field
  for (let y = GROUND_Y; y < H; y++)
    for (let x = 0; x < W; x++) {
      const stripe = Math.floor((x + (y - GROUND_Y) * 1.6) / 22) % 2 === 0;
      let col: string = stripe ? C.grass : C.grassLight;
      if (y === GROUND_Y) col = C.grassDark;
      else if (y < GROUND_Y + 3 && bayer(x, y) > 0.6) col = C.grassDark;
      px(r, x, y, col);
    }
  // tufts & flowers
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(noise(i, 11) * W);
    const y = GROUND_Y + 3 + Math.floor(noise(i, 13) * (H - GROUND_Y - 4));
    px(r, x, y, C.grassDeep);
    px(r, x + 1, y - 1, C.grassDark);
    if (i % 9 === 0) px(r, x + 2, y - 1, [C.coral, C.goldLight, C.white, C.purpleLight][i % 4]);
  }
  // worn earth where the archer stands
  for (let y = 126; y < 140; y++)
    for (let x = 6; x < 60; x++) {
      const e = ((x - 30) / 25) ** 2 + ((y - 133) / 6) ** 2;
      if (e < 1 - bayer(x, y) * 0.35) px(r, x, y, e < 0.55 ? C.sand : C.sandDark);
    }

  // round hay bale beside the target
  const bale = (bx: number, by: number, br: number) => {
    disc(r, bx + 1, by + 2, br, C.grassDeep);
    disc(r, bx, by, br, C.strawDark);
    disc(r, bx - 0.5, by - 0.5, br - 1, C.straw);
    for (let k = 1; k < br - 1; k += 2.2) {
      for (let a = 0; a < Math.PI * 2; a += 0.35) {
        if (noise(Math.round(a * 10), Math.round(k), 7) > 0.45) px(r, bx + Math.cos(a) * k, by + Math.sin(a) * k, C.strawDark);
      }
    }
    px(r, bx - br / 2, by - br / 2, C.cream);
  };
  bale(228, 126, 9);
  bale(214, 132, 7);
  // square bale with spare arrows, behind the archer
  rect(r, 70, 118, 16, 9, C.strawDark);
  rect(r, 70, 118, 16, 2, C.straw);
  for (let x = 71; x < 86; x += 3) px(r, x, 121 + (x % 2), C.woodDark);
  rect(r, 70, 122, 16, 1, C.wood);
  for (let i = 0; i < 3; i++) {
    line(r, 73 + i * 4, 117, 75 + i * 4, 108, C.woodLight);
    px(r, 75 + i * 4, 107, C.coral);
    px(r, 76 + i * 4, 107, C.coralDark);
  }

  // target stand: chunky A-frame with a crossbar
  const legTop = TARGET.y + 22;
  const legs: [number, number, number, number][] = [
    [TARGET.x - 22, legTop, TARGET.x - 33, 146],
    [TARGET.x + 20, legTop, TARGET.x + 31, 146],
    [TARGET.x + 2, legTop, TARGET.x + 4, 139],
  ];
  for (const [x0, y0, x1, y1] of legs) {
    line(r, x0 - 1, y0, x1 - 1, y1, C.ink);
    line(r, x0, y0, x1, y1, C.woodLight);
    line(r, x0 + 1, y0, x1 + 1, y1, C.wood);
    line(r, x0 + 2, y0, x1 + 2, y1, C.woodDark);
    line(r, x0 + 3, y0, x1 + 3, y1, C.ink);
  }
  rect(r, TARGET.x - 30, 131, 61, 3, C.woodDark);
  rect(r, TARGET.x - 30, 131, 61, 1, C.woodLight);
  // the boss has thickness: a darker straw edge peeking out lower-right
  const RR = TARGET.R * 1.1;
  for (let y = TARGET.y - RR; y < TARGET.y + RR + 5; y++)
    for (let x = TARGET.x - RR; x < TARGET.x + RR + 5; x++) {
      const d = Math.hypot(x + 0.5 - TARGET.x - 3, y + 0.5 - TARGET.y - 3);
      if (d <= RR + 1) px(r, x, y, d > RR ? C.ink : bayer(x, y) > 0.5 ? C.strawDark : C.wood);
    }
  // shadow ellipse
  for (let y = 143; y < 151; y++)
    for (let x = TARGET.x - 40; x < TARGET.x + 42; x++) {
      const e = ((x - TARGET.x) / 40) ** 2 + ((y - 147) / 4) ** 2;
      if (e < 1 && bayer(x, y) > 0.35) px(r, x, y, C.grassDeep);
    }

  // festival bunting across the sky
  const sag = (x: number) => 5 + 10 * Math.sin(((x - 96) / (W - 96)) * Math.PI);
  for (let x = 96; x < W; x++) px(r, x, Math.round(sag(x)), C.inkSoft);
  const flags = [C.gold, C.purple, C.red, C.green, C.coral, C.blue];
  let fi = 0;
  for (let x = 100; x < W - 4; x += 9) {
    const y0 = Math.round(sag(x + 2)) + 1;
    const col = flags[fi++ % flags.length];
    for (let k = 0; k < 6; k++) {
      const w = Math.max(0, 5 - k);
      for (let j = 0; j < w; j++) px(r, x + Math.floor((5 - w) / 2) + j, y0 + k, k === 0 ? C.ink : j === 0 ? col : col);
    }
    px(r, x + 2, y0 + 5, col);
  }
  return r;
}

// ─────────────────────────────── Archer ───────────────────────────────
export const ARCHER_W = 26;
export const ARCHER_H = 46;
/** Archer-local anchor points. */
export const ARCHER_HAND = { x: 24, y: 16 }; // bow hand (grips the bow)
export const ARCHER_SHOULDER = { x: 13, y: 15 }; // drawing-arm shoulder

/** Hooded archer facing right. The drawing arm is animated separately. */
export function drawArcher(frame: 0 | 1 = 0): Raster {
  const r = raster(ARCHER_W, ARCHER_H);
  const trousers = '#3d3550';
  // boots & legs
  rect(r, 7, 34, 3, 8, trousers);
  rect(r, 12, 34, 3, 8, trousers);
  rect(r, 6, 42, 5, 3, C.woodDark);
  rect(r, 12, 42, 5, 3, C.woodDark);
  px(r, 7, 42, C.wood);
  px(r, 13, 42, C.wood);
  // cape on the back — sways between two frames
  for (let y = 12; y < 38; y++) {
    const w = 2 + Math.floor((y - 12) / 9) + (frame === 1 && y > 26 ? 1 : 0);
    rect(r, 5 - w, y, w + 1, 1, y > 30 && bayer(0, y) > 0.5 ? C.purple : C.purpleDark);
    if (y > 20) px(r, 5 - w, y, C.purpleLight);
  }
  // quiver strapped to the back
  line(r, 3, 12, 7, 27, C.woodDark);
  line(r, 4, 12, 8, 27, C.wood);
  px(r, 2, 10, C.coral);
  px(r, 3, 9, C.coralDark);
  px(r, 4, 10, C.coral);
  px(r, 5, 9, C.coral);
  // tunic / cloak body
  for (let y = 13; y < 35; y++) {
    const flare = Math.floor((y - 13) / 6);
    const x0 = 6 - flare;
    const x1 = 15 + flare;
    for (let x = x0; x <= x1; x++) {
      let col: string = C.purple;
      if (x <= x0 + 1) col = C.purpleLight;
      else if (x >= x1 - 1 || (y > 28 && bayer(x, y) > 0.5)) col = C.purpleDark;
      px(r, x, y, col);
    }
  }
  rect(r, 5, 26, 12, 2, C.woodDark); // belt
  px(r, 12, 26, C.gold);
  px(r, 12, 27, C.goldDark);
  rect(r, 7, 28, 3, 3, C.wood); // pouch
  px(r, 7, 28, C.woodLight);
  for (let x = 3; x <= 19; x++) if ((x & 1) === 0) px(r, x, 34, C.gold); // hem trim
  // hood & face
  for (let y = 0; y < 14; y++)
    for (let x = 4; x < 19; x++) {
      const d = Math.hypot(x + 0.5 - 11.5, y + 0.5 - 7.5);
      if (d > 6.3) continue;
      let col: string = d < 2 && x < 10 ? C.purpleLight : C.purple;
      if (x > 12 && y > 4 && y < 12 && d < 5) col = '#f2c9a0'; // face
      if (x > 15 && y > 8 && y < 11 && d < 5) col = '#e2ad85'; // jaw shade
      if (y > 10 && x < 9) col = C.purpleDark;
      px(r, x, y, col);
    }
  px(r, 15, 7, C.ink); // eye
  px(r, 9, 2, C.purpleLight); // hood highlight
  px(r, 8, 3, C.purpleLight);
  px(r, 14, 5, C.purpleDark); // hood brim
  px(r, 15, 5, C.purpleDark);
  px(r, 16, 5, C.purpleDark);
  rect(r, 3, 3, 2, 2, C.purple); // hood tip
  // bow arm reaching to the grip
  rect(r, 14, 14, 8, 3, C.purple);
  rect(r, 14, 16, 8, 1, C.purpleDark);
  rect(r, 18, 14, 4, 3, C.woodDark); // leather bracer
  px(r, 18, 14, C.wood);
  rect(r, 22, 15, 3, 3, '#f2c9a0');
  px(r, 21, 14, C.gold);
  px(r, 21, 16, C.gold);
  outline(r, C.ink);
  return r;
}
