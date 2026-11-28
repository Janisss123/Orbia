import Phaser from 'phaser';
import { C, RESULT_COLORS } from '@/art/palette';
import type { ResultCategory } from '@core/types.ts';
import type { PovEnd } from './PovRig';
import { FLIGHT_WORLD, flightCamPath, projectFlight, type FlightCam } from './flight';

/**
 * The arrow-cam. A tiny 2D "world" (ground, fence, trees, bunting, the target)
 * is projected with a pinhole camera that rides just behind and above the arrow,
 * so the viewer actually travels down the range with it. Pure pixel-art 2D:
 * every object is a flat shape scaled by 1/depth.
 *
 * World units: the target has radius 1 and its centre sits at (0, TY, D).
 * The camera path ends on exactly the framing the impact close-up will use,
 * so the cut to the real target is seamless and the landing spot is exact.
 */
const SW = 240;
const SH = 160;
const { CX, HORIZON, F, TY, D } = FLIGHT_WORLD;

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;
const TARGET_SIZES = [11, 16, 24, 34, 44] as const;

interface Obj {
  kind: 'post' | 'tree' | 'bale' | 'bunting' | 'marker';
  x: number;
  z: number;
  s: number;
  c: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  col: number;
  alive: boolean;
  /** Streaks render as short lines along their velocity. */
  streak: boolean;
  /** Four-point twinkling sparkle. */
  star: boolean;
}

/** How each result's arrow trail looks while it flies. Misses get nothing. */
const TRAIL: Record<ResultCategory, { rate: number; ribbons: number; len: number; glow: number; flakes: string[]; streak: string; core: string }> = {
  bullseye: { rate: 13, ribbons: 4, len: 95, glow: 0.7, flakes: [C.gold, C.goldLight, C.white, C.goldLight], streak: C.gold, core: C.goldLight },
  extremely_close: { rate: 7, ribbons: 2, len: 60, glow: 0.45, flakes: [C.purple, C.purpleLight, '#d9ccff'], streak: C.purple, core: C.purpleLight },
  close: { rate: 3.5, ribbons: 1, len: 42, glow: 0.18, flakes: [C.red, C.redLight], streak: C.red, core: C.redLight },
  far_away: { rate: 1.4, ribbons: 1, len: 20, glow: 0, flakes: [C.green, C.greenLight], streak: C.green, core: C.greenLight },
  completely_wrong: { rate: 0, ribbons: 0, len: 0, glow: 0, flakes: [], streak: C.gray, core: C.gray },
};

export class FlightRig {
  /** 0 → 1 over the flight (tweened by the scene). */
  t = 0;
  private root: Phaser.GameObjects.Container;
  private sky: Phaser.GameObjects.Image;
  private ground: Phaser.GameObjects.Graphics;
  private scen: Phaser.GameObjects.Graphics;
  private target: Phaser.GameObjects.Image;
  private marks: Phaser.GameObjects.Graphics;
  private trail: Phaser.GameObjects.Graphics;
  private glow: Phaser.GameObjects.Graphics;
  private arrow: Phaser.GameObjects.Graphics;
  private lines: Phaser.GameObjects.Graphics;
  private objs: Obj[] = [];
  private pool: Particle[] = [];
  private emitAcc = 0;
  private lastTime = 0;
  private result: ResultCategory = 'close';
  private landing = { ux: 0, uy: 0 };
  private hits: { ux: number; uy: number }[] = [];
  private path = flightCamPath({ x: CX, y: HORIZON, r: 44 });
  private reduced = false;

  constructor(scene: Phaser.Scene) {
    this.sky = scene.add.image(CX, 82, 'pov-far').setOrigin(0.5, 82 / SH);
    this.ground = scene.add.graphics();
    this.scen = scene.add.graphics();
    this.target = scene.add.image(0, 0, 'tgt11');
    this.marks = scene.add.graphics();
    this.lines = scene.add.graphics();
    this.glow = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.trail = scene.add.graphics();
    this.arrow = scene.add.graphics();
    this.root = scene.add
      .container(0, 0, [this.sky, this.ground, this.scen, this.target, this.marks, this.lines, this.glow, this.trail, this.arrow])
      .setDepth(49)
      .setVisible(false);
    for (let i = 0; i < 320; i++) this.pool.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, col: 0, alive: false, streak: false, star: false });
    this.buildWorld();
  }

  get visible() {
    return this.root.visible;
  }

  /** Deterministic scenery along the range. */
  private buildWorld() {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let z = 0.6; z < D + 6; z += 0.9) {
      this.objs.push({ kind: 'post', x: -2.6, z, s: 1, c: 0 });
      this.objs.push({ kind: 'post', x: 2.6, z, s: 1, c: 0 });
    }
    for (let z = 1; z < D + 10; z += 1.6) {
      this.objs.push({ kind: 'tree', x: -(4.2 + rnd() * 3), z: z + rnd() * 0.8, s: 0.6 + rnd() * 0.5, c: 0 });
      this.objs.push({ kind: 'tree', x: 4.2 + rnd() * 3, z: z + rnd() * 0.8, s: 0.6 + rnd() * 0.5, c: 0 });
    }
    for (let z = 2; z < D - 1; z += 2) {
      this.objs.push({ kind: 'marker', x: -0.55, z, s: 1, c: 0 });
      this.objs.push({ kind: 'marker', x: 0.55, z, s: 1, c: 0 });
    }
    for (const z of [5.2, 8.6, 11.6]) this.objs.push({ kind: 'bunting', x: 0, z, s: 1, c: Math.floor(z) });
    this.objs.push({ kind: 'bale', x: 1.9, z: D - 0.3, s: 0.42, c: 0 });
    this.objs.push({ kind: 'bale', x: 2.5, z: D + 0.4, s: 0.36, c: 0 });
    this.objs.push({ kind: 'bale', x: -2.2, z: D + 1.2, s: 0.4, c: 0 });
    this.objs.sort((a, b) => b.z - a.z); // far to near
  }

  begin(opts: { result: ResultCategory; landing: { ux: number; uy: number }; end: PovEnd; hits: { ux: number; uy: number }[]; reduced: boolean }) {
    this.result = opts.result;
    this.landing = opts.landing;
    this.hits = opts.hits;
    this.reduced = opts.reduced;
    this.t = 0;
    this.emitAcc = 0;
    this.lastTime = 0;
    for (const p of this.pool) p.alive = false;
    // start on the aim view's framing, end exactly on the close-up's framing
    this.path = flightCamPath(opts.end);
    this.root.setVisible(true);
    this.update(0);
  }

  finish() {
    this.root.setVisible(false);
  }

  private camAt(t: number): FlightCam {
    return this.path.at(t);
  }

  update(time: number) {
    if (!this.root.visible) return;
    const dt = this.lastTime ? Math.min(0.05, (time - this.lastTime) / 1000) : 0.016;
    this.lastTime = time;
    const t = Math.min(1, Math.max(0, this.t));
    const cam = this.camAt(t);
    const speed = Math.max(0, (this.camAt(Math.min(1, t + 0.01)).z - cam.z) / 0.01); // world units per unit t
    const proj = (x: number, y: number, z: number) => projectFlight(cam, x, y, z);

    // sky barely moves; it only yaws a touch with the camera
    this.sky.setPosition(CX - cam.x * 6, 82 + (cam.y - this.path.start.y) * 4);

    // ground: perspective rows with stripes rushing toward the camera
    const g = this.ground;
    g.clear();
    for (let sy = HORIZON + 1; sy < SH; sy++) {
      const dz = (F * cam.y) / (sy - HORIZON);
      const wz = cam.z + dz;
      const band = Math.floor(wz / 0.55) & 1;
      g.fillStyle(hex(band ? C.grass : C.grassLight), 1);
      g.fillRect(0, sy, SW, 1);
      // the shooting lane, and darker grass outside the fences
      const k = F / dz;
      const lx = CX + (-0.35 - cam.x) * k;
      const rx = CX + (0.35 - cam.x) * k;
      g.fillStyle(hex(band ? C.sand : C.sandDark), 1);
      g.fillRect(lx, sy, Math.max(1, rx - lx), 1);
      const fl = CX + (-2.6 - cam.x) * k;
      const fr = CX + (2.6 - cam.x) * k;
      g.fillStyle(hex(band ? C.grassDark : C.grassDeep), 1);
      if (fl > 0) g.fillRect(0, sy, fl, 1);
      if (fr < SW) g.fillRect(fr, sy, SW - fr, 1);
    }

    // scenery, far to near
    const s = this.scen;
    s.clear();
    const flags = [C.gold, C.purple, C.red, C.green, C.coral, C.blue];
    for (const o of this.objs) {
      const dz = o.z - cam.z;
      if (dz < 0.35) continue;
      const base = proj(o.x, 0, o.z);
      if (o.kind !== 'bunting' && (base.x < -60 || base.x > SW + 60)) continue;
      const k = base.k;
      if (o.kind === 'post') {
        const w = Math.max(1, 0.12 * k);
        const h = 0.75 * k;
        s.fillStyle(hex(C.woodDark), 1);
        s.fillRect(base.x - w / 2, base.y - h, w, h);
        s.fillStyle(hex(C.woodLight), 1);
        s.fillRect(base.x - w / 2, base.y - h, Math.max(1, w * 0.35), h);
        // rail toward the next post
        const nz = o.z + 0.9;
        if (nz - cam.z > 0.35) {
          const n = proj(o.x, 0, nz);
          s.lineStyle(Math.max(1, 0.06 * k), hex(C.woodDark), 1);
          s.lineBetween(base.x, base.y - h * 0.8, n.x, n.y - 0.75 * n.k * 0.8);
          s.lineBetween(base.x, base.y - h * 0.4, n.x, n.y - 0.75 * n.k * 0.4);
        }
      } else if (o.kind === 'tree') {
        const r = o.s * k;
        s.fillStyle(hex(C.woodDark), 1);
        s.fillRect(base.x - Math.max(1, 0.1 * k), base.y - 0.7 * k, Math.max(1, 0.2 * k), 0.7 * k);
        s.fillStyle(hex(C.hillDark), 1);
        s.fillCircle(base.x, base.y - 0.7 * k - r * 0.7, r);
        s.fillStyle(hex(C.grassDark), 1);
        s.fillCircle(base.x - r * 0.25, base.y - 0.7 * k - r * 0.9, r * 0.65);
      } else if (o.kind === 'bale') {
        const r = o.s * k;
        s.fillStyle(hex(C.strawDark), 1);
        s.fillCircle(base.x, base.y - r, r);
        s.fillStyle(hex(C.straw), 1);
        s.fillCircle(base.x - r * 0.15, base.y - r * 1.1, r * 0.8);
      } else if (o.kind === 'marker') {
        const h = 0.22 * k;
        s.fillStyle(hex(C.cream), 1);
        s.fillRect(base.x - Math.max(1, 0.04 * k), base.y - h, Math.max(1, 0.08 * k), h);
        s.fillStyle(hex(C.red), 1);
        s.fillRect(base.x - Math.max(1, 0.04 * k), base.y - h, Math.max(1, 0.08 * k), Math.max(1, h * 0.3));
      } else if (o.kind === 'bunting') {
        // a rope of pennants strung across the range — the camera flies under it
        const left = proj(-2.6, 2.3, o.z);
        const right = proj(2.6, 2.3, o.z);
        const sag = 0.35 * k;
        s.lineStyle(Math.max(1, 0.03 * k), hex(C.inkSoft), 1);
        const pts = 12;
        let prev = { x: left.x, y: left.y };
        for (let i = 1; i <= pts; i++) {
          const u = i / pts;
          const p = { x: left.x + (right.x - left.x) * u, y: left.y + (right.y - left.y) * u + Math.sin(u * Math.PI) * sag };
          s.lineBetween(prev.x, prev.y, p.x, p.y);
          if (i < pts) {
            const fw = 0.18 * k;
            const fh = 0.3 * k;
            s.fillStyle(hex(flags[(i + o.c) % flags.length]), 1);
            s.fillTriangle(p.x - fw, p.y, p.x + fw, p.y, p.x, p.y + fh);
          }
          prev = p;
        }
      }
    }

    // the target, swelling as we close in
    const tc = proj(0, TY, D);
    const r = tc.k;
    let size: number = TARGET_SIZES[0];
    for (const sz of TARGET_SIZES) if (Math.abs(Math.log(r / sz)) < Math.abs(Math.log(r / size))) size = sz;
    this.target.setTexture(size === 44 ? 'target' : `tgt${size}`).setScale(r / size).setPosition(tc.x, tc.y);
    const m = this.marks;
    m.clear();
    const lw = Math.max(1, r * 0.08);
    for (const side of [-1, 1]) {
      m.lineStyle(lw + 1, hex(C.ink), 1);
      m.lineBetween(tc.x + side * r * 0.45, tc.y + r * 0.5, tc.x + side * r * 0.75, tc.y + r * (TY / 1));
      m.lineStyle(lw, hex(C.wood), 1);
      m.lineBetween(tc.x + side * r * 0.45, tc.y + r * 0.5, tc.x + side * r * 0.75, tc.y + r * (TY / 1));
    }
    const mk = Math.max(1, r * 0.07);
    for (const h of this.hits) {
      const hx = tc.x + h.ux * r;
      const hy = tc.y + h.uy * r;
      m.fillStyle(hex(C.ink), 1);
      m.fillCircle(hx, hy, mk * 1.4 + 0.5);
      m.fillStyle(hex(C.coral), 1);
      m.fillTriangle(hx, hy, hx - mk * 1.3, hy - mk * 1.1, hx + mk * 0.2, hy - mk * 1.6);
      m.fillTriangle(hx, hy, hx + mk * 1.5, hy + mk * 0.2, hx + mk * 0.6, hy + mk * 1.4);
      m.fillTriangle(hx, hy, hx - mk * 1.2, hy + mk * 1.2, hx - mk * 1.5, hy + mk * 0.1);
      m.fillStyle(hex(C.purple), 1);
      m.fillRect(hx - 0.5, hy - 0.5, 1, 1);
    }

    // where the arrow will strike, on screen right now
    const land = { x: tc.x + this.landing.ux * r, y: tc.y + this.landing.uy * r };

    // speed lines rushing out of the vanishing point
    const sl = this.lines;
    sl.clear();
    const intensity = Math.min(1, speed / 9);
    if (!this.reduced) {
      for (let i = 0; i < 26; i++) {
        const a = i * 2.399963 + (i % 3) * 0.37;
        const travel = ((time * (0.45 + intensity * 0.5) + i * 61) % 160) / 160;
        const inner = r * 1.2 + 10 + travel * 170;
        const len = 4 + travel * 30 * intensity;
        sl.lineStyle(1, hex(C.cream), (0.15 + 0.5 * travel) * intensity);
        sl.lineBetween(land.x + Math.cos(a) * inner, land.y + Math.sin(a) * inner, land.x + Math.cos(a) * (inner + len), land.y + Math.sin(a) * (inner + len));
      }
    }

    // the arrow: over-the-shoulder view, riding ahead of the camera
    const late = Math.max(0, (t - 0.8) / 0.2); // final stretch: the arrow pulls away into the target
    const ke = late * late * (3 - 2 * late);
    const bob = Math.sin(time / 90) * 0.8 * (1 - late);
    const tail0 = { x: CX + 6 + bob, y: 128 };
    const dirx = land.x - tail0.x;
    const diry = land.y - tail0.y;
    const dl = Math.hypot(dirx, diry) || 1;
    const ux = dirx / dl;
    const uy = diry / dl;
    const len0 = 50;
    const tip0 = { x: tail0.x + ux * len0, y: tail0.y + uy * len0 };
    const tip = { x: tip0.x + (land.x - tip0.x) * ke, y: tip0.y + (land.y - tip0.y) * ke };
    const len = len0 * (1 - 0.8 * ke);
    const tail = { x: tip.x - ux * len, y: tip.y - uy * len };
    const roll = time / 70;

    // trail: glow, light ribbons and flakes streaming back past the camera
    const cfg = TRAIL[this.result];
    const gl = this.glow;
    gl.clear();
    const tr = this.trail;
    tr.clear();
    if (cfg.rate > 0 && !this.reduced) {
      if (cfg.glow) {
        const pulse = 0.75 + 0.25 * Math.sin(time / 55);
        const big = this.result === 'bullseye' ? 1.2 : 1;
        gl.fillStyle(hex(cfg.core), cfg.glow * pulse);
        gl.fillCircle(tail.x, tail.y, 9 * big * (1 - 0.6 * ke));
        gl.fillStyle(hex(cfg.streak), cfg.glow * 0.3 * pulse);
        gl.fillCircle(tail.x, tail.y, 17 * big * (1 - 0.6 * ke));
        if (this.result === 'bullseye' || this.result === 'extremely_close') {
          // an aura along the whole shaft
          gl.lineStyle(this.result === 'bullseye' ? 17 : 13, hex(cfg.core), cfg.glow * 0.28 * pulse);
          gl.lineBetween(tail.x, tail.y, tip.x, tip.y);
          gl.lineStyle(this.result === 'bullseye' ? 13 : 10, hex(cfg.core), cfg.glow * 0.4 * pulse);
          gl.lineBetween(tail.x, tail.y, tip.x, tip.y);
        }
      }
      // light ribbons fan out from the tail and spiral back past the viewer
      const back = { x: -ux, y: -uy };
      for (let rb = 0; rb < cfg.ribbons; rb++) {
        const off = (rb - (cfg.ribbons - 1) / 2) * 1.05 + Math.sin(time / 260 + rb) * 0.2;
        const bx = back.x * Math.cos(off) - back.y * Math.sin(off);
        const by = back.x * Math.sin(off) + back.y * Math.cos(off);
        let px = tail.x;
        let py = tail.y;
        const segs = 10;
        for (let i = 1; i <= segs; i++) {
          const u = i / segs;
          const wob = Math.sin(time / 70 + u * 7 + rb * 2.1) * (1.5 + u * 8);
          const nx = tail.x + bx * cfg.len * u - by * wob;
          const ny = tail.y + by * cfg.len * u + bx * wob;
          const a = (1 - u) * (rb === 0 ? 1 : 0.75);
          tr.lineStyle(Math.max(1, 4 * (1 - u * 0.6)), hex(cfg.streak), a * 0.5);
          tr.lineBetween(px, py, nx, ny);
          tr.lineStyle(1, hex(cfg.core), a);
          tr.lineBetween(px, py, nx, ny);
          px = nx;
          py = ny;
        }
      }
      // emit flakes from the tail (pooled particles)
      this.emitAcc += cfg.rate * (dt * 60);
      while (this.emitAcc >= 1) {
        this.emitAcc -= 1;
        const p = this.pool.find((q) => !q.alive);
        if (!p) break;
        const ang = (Math.random() - 0.5) * 2.6; // fan out behind the arrow
        const dx = back.x * Math.cos(ang) - back.y * Math.sin(ang);
        const dy = back.x * Math.sin(ang) + back.y * Math.cos(ang);
        const streak = Math.random() < (this.result === 'bullseye' ? 0.35 : this.result === 'extremely_close' ? 0.25 : 0.12);
        const sp = streak ? 120 + Math.random() * 90 : 30 + Math.random() * 70;
        p.alive = true;
        p.streak = streak;
        p.star = !streak && Math.random() < (this.result === 'bullseye' ? 0.22 : this.result === 'extremely_close' ? 0.1 : 0);
        p.x = tail.x + (Math.random() - 0.5) * 5;
        p.y = tail.y + (Math.random() - 0.5) * 5;
        p.vx = dx * sp;
        p.vy = dy * sp;
        p.life = 0;
        p.max = streak ? 0.25 + Math.random() * 0.2 : 0.4 + Math.random() * 0.5;
        p.size = this.result === 'bullseye' ? (Math.random() < 0.4 ? 2 : 1) : Math.random() < 0.2 ? 2 : 1;
        p.col = hex(cfg.flakes[Math.floor(Math.random() * cfg.flakes.length)]);
      }
    }
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.life += dt;
      if (p.life >= p.max) {
        p.alive = false;
        continue;
      }
      // things left behind rush outward toward the viewer and grow
      p.vx *= 1.02;
      p.vy *= 1.02;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const u = p.life / p.max;
      const twinkle = this.result === 'bullseye' && (Math.floor(time / 50 + p.x) & 1) ? 0.6 : 1;
      if (p.streak) {
        tr.lineStyle(1, p.col, (1 - u) * 0.9);
        tr.lineBetween(p.x, p.y, p.x - p.vx * 0.06, p.y - p.vy * 0.06);
      } else if (p.star) {
        const arm = 1 + Math.round(u * 2);
        const on = (Math.floor(time / 70 + p.y) & 1) === 0;
        tr.fillStyle(hex(on ? C.white : C.goldLight), 1 - u);
        tr.fillRect(Math.round(p.x) - arm, Math.round(p.y), arm * 2 + 1, 1);
        tr.fillRect(Math.round(p.x), Math.round(p.y) - arm, 1, arm * 2 + 1);
      } else {
        tr.fillStyle(p.col, (1 - u) * twinkle);
        const sz = p.size * (1 + u * 1.5);
        tr.fillRect(Math.round(p.x), Math.round(p.y), sz, sz);
      }
    }

    // draw the arrow last so it is always clearly visible
    const a = this.arrow;
    a.clear();
    const nx = -uy;
    const ny = ux;
    const wTail = 5.5 * (1 - 0.6 * ke);
    const wTip = 2;
    // ink outline, then the wooden shaft (tapering into the distance)
    a.fillStyle(hex('#0f0b1c'), 1);
    a.fillTriangle(tail.x + nx * (wTail + 1), tail.y + ny * (wTail + 1), tail.x - nx * (wTail + 1), tail.y - ny * (wTail + 1), tip.x + nx * (wTip + 1), tip.y + ny * (wTip + 1));
    a.fillTriangle(tail.x - nx * (wTail + 1), tail.y - ny * (wTail + 1), tip.x - nx * (wTip + 1), tip.y - ny * (wTip + 1), tip.x + nx * (wTip + 1), tip.y + ny * (wTip + 1));
    a.fillStyle(hex(C.woodLight), 1);
    a.fillTriangle(tail.x + nx * wTail, tail.y + ny * wTail, tail.x - nx * wTail, tail.y - ny * wTail, tip.x + nx * wTip, tip.y + ny * wTip);
    a.fillTriangle(tail.x - nx * wTail, tail.y - ny * wTail, tip.x - nx * wTip, tip.y - ny * wTip, tip.x + nx * wTip, tip.y + ny * wTip);
    a.lineStyle(1, hex(C.wood), 1);
    a.lineBetween(tail.x - nx * wTail * 0.4, tail.y - ny * wTail * 0.4, tip.x - nx * 0.6, tip.y - ny * 0.6);
    // steel head
    const hs = 4 * (1 - 0.5 * ke);
    a.fillStyle(hex('#0f0b1c'), 1);
    a.fillTriangle(tip.x + nx * (hs + 1), tip.y + ny * (hs + 1), tip.x - nx * (hs + 1), tip.y - ny * (hs + 1), tip.x + ux * (hs * 2.2 + 1), tip.y + uy * (hs * 2.2 + 1));
    a.fillStyle(hex(C.steel), 1);
    a.fillTriangle(tip.x + nx * hs, tip.y + ny * hs, tip.x - nx * hs, tip.y - ny * hs, tip.x + ux * hs * 2.2, tip.y + uy * hs * 2.2);
    a.fillStyle(hex(C.steelLight), 1);
    a.fillTriangle(tip.x + nx * hs * 0.6, tip.y + ny * hs * 0.6, tip.x, tip.y, tip.x + ux * hs * 1.8, tip.y + uy * hs * 1.8);
    // three spinning fletching vanes at the tail
    const vl = 14 * (1 - 0.65 * ke);
    for (let i = 0; i < 3; i++) {
      const ang = roll + (i * Math.PI * 2) / 3;
      const vx = Math.cos(ang);
      const vy = Math.sin(ang) * 0.55; // squashed: seen from above and behind
      const bx = tail.x + ux * 3;
      const by = tail.y + uy * 3;
      a.fillStyle(hex('#0f0b1c'), 1);
      a.fillTriangle(bx, by, tail.x + vx * (vl + 1), tail.y + vy * (vl + 1) + 1, tail.x - ux * 3, tail.y - uy * 3);
      a.fillStyle(hex(i === 0 ? C.coral : i === 1 ? C.redLight : C.coralDark), 1);
      a.fillTriangle(bx, by, tail.x + vx * vl, tail.y + vy * vl, tail.x - ux * 2, tail.y - uy * 2);
    }
    a.fillStyle(hex(C.purple), 1);
    a.fillRect(tail.x - 1, tail.y - 1, 2, 2);
  }
}

/** Trail settings per result (exposed for tests). */
export const FLIGHT_TRAILS = TRAIL;
export const trailColor = (r: ResultCategory) => RESULT_COLORS[r].base;
