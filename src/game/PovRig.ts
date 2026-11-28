import Phaser from 'phaser';
import { C } from '@/art/palette';
import { drawTarget } from '@/art/sprites';
import {
  FP_BOW_POS,
  FP_GRIP,
  FP_TIPS,
  POV_H,
  POV_TARGET,
  POV_VP,
  POV_W,
  drawArrowBack,
  drawFpBow,
  drawFpFist,
  drawFpHand,
  drawPovFar,
  drawPovNear,
} from '@/art/pov';

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;
/** Pre-rendered target sizes, so the approaching target always stays crisp. */
const TARGET_SIZES = [11, 16, 24, 34, 44] as const;
const HAND_REST = { x: 123, y: 116 };
const HAND_FULL = { x: 128, y: 140 };

export interface PovEnd {
  /** Screen position and radius the real target will have after the cut. */
  x: number;
  y: number;
  r: number;
}

/**
 * The first-person half of the cinematic shot: a 2D pixel-art "camera" built
 * from parallax layers that scale around the vanishing point, a foreground bow,
 * hands and string, and the arrow seen from behind. The scene tweens the public
 * fields (draw, follow, recoil…) and calls `update` every frame.
 */
export class PovRig {
  draw = 0;
  /** 0 → 1 as the camera chases the arrow to the target. */
  follow = 0;
  recoil = 0;
  tremble = 0;
  dimAmount = 0;
  speedLines = false;
  arrowNocked = true;
  stringVibe = 0;
  /** 0 → 1 as the foreground (bow, hands) falls away when the arrow-cam takes over. */
  fgDrop = 0;

  private root: Phaser.GameObjects.Container;
  private far: Phaser.GameObjects.Image;
  private near: Phaser.GameObjects.Image;
  private target: Phaser.GameObjects.Image;
  private world: Phaser.GameObjects.Graphics;
  private fx: Phaser.GameObjects.Graphics;
  private flyer: Phaser.GameObjects.Image;
  private fg: Phaser.GameObjects.Container;
  private fgGfx: Phaser.GameObjects.Graphics;
  private hand: Phaser.GameObjects.Image;
  private dim: Phaser.GameObjects.Rectangle;
  private hits: { ux: number; uy: number }[] = [];
  private landing = { ux: 0, uy: 0 };
  private end: PovEnd = { x: POV_TARGET.x, y: POV_TARGET.y, r: 44 };

  constructor(scene: Phaser.Scene) {
    const add = (key: string, canvas: HTMLCanvasElement) => {
      if (!scene.textures.exists(key)) scene.textures.addCanvas(key, canvas);
    };
    add('pov-far', drawPovFar().canvas);
    add('pov-near', drawPovNear().canvas);
    add('fp-bow', drawFpBow().canvas);
    add('fp-fist', drawFpFist().canvas);
    add('fp-hand', drawFpHand().canvas);
    add('arrow-back', drawArrowBack().canvas);
    for (const s of TARGET_SIZES) if (s !== 44) add(`tgt${s}`, drawTarget(s).canvas);

    const vx = POV_VP.x / POV_W;
    const vy = POV_VP.y / POV_H;
    this.far = scene.add.image(POV_VP.x, POV_VP.y, 'pov-far').setOrigin(vx, vy);
    this.near = scene.add.image(POV_VP.x, POV_VP.y, 'pov-near').setOrigin(vx, vy);
    this.world = scene.add.graphics();
    this.target = scene.add.image(POV_TARGET.x, POV_TARGET.y, 'tgt11');
    this.fx = scene.add.graphics();
    this.flyer = scene.add.image(0, 0, 'arrow-back').setVisible(false);
    this.fgGfx = scene.add.graphics();
    const bow = scene.add.image(FP_BOW_POS.x, FP_BOW_POS.y, 'fp-bow').setOrigin(0, 0);
    const fist = scene.add.image(FP_GRIP.x - 13, FP_GRIP.y - 10, 'fp-fist').setOrigin(0, 0);
    this.hand = scene.add.image(HAND_REST.x, HAND_REST.y, 'fp-hand').setOrigin(0.4, 0.45);
    this.fg = scene.add.container(0, 0, [this.fgGfx, bow, fist, this.hand]);
    this.dim = scene.add.rectangle(-40, -40, POV_W + 80, POV_H + 80, hex('#0f0b1c'), 1).setOrigin(0, 0).setAlpha(0);
    this.root = scene.add
      .container(0, 0, [this.far, this.near, this.world, this.target, this.fx, this.flyer, this.fg, this.dim])
      .setDepth(50)
      .setVisible(false);
  }

  get visible() {
    return this.root.visible;
  }

  begin(hits: { ux: number; uy: number }[]) {
    this.hits = hits;
    this.draw = 0.15;
    this.follow = 0;
    this.recoil = 0;
    this.tremble = 0;
    this.dimAmount = 0;
    this.stringVibe = 0;
    this.speedLines = false;
    this.arrowNocked = true;
    this.fgDrop = 0;
    this.flyer.setVisible(false);
    for (const o of [this.far, this.near, this.world, this.target, this.fx]) o.setVisible(true);
    this.root.setVisible(true);
    this.update(0);
  }

  /** Hand the world over to the arrow-cam; only the falling bow stays on top. */
  enterFlight() {
    for (const o of [this.far, this.near, this.world, this.target, this.fx, this.flyer]) o.setVisible(false);
    this.speedLines = false;
  }

  aimAt(landing: { ux: number; uy: number }, end: PovEnd) {
    this.landing = landing;
    this.end = end;
  }

  release() {
    this.arrowNocked = false;
    this.speedLines = true;
  }

  finish() {
    this.root.setVisible(false);
    this.speedLines = false;
  }

  update(time: number) {
    if (!this.root.visible) return;
    const f = Math.min(1, Math.max(0, this.follow));
    // hyperbolic approach: the target swells slowly, then rushes at you
    const r0 = POV_TARGET.r;
    const d = 1 - f * (1 - r0 / this.end.r);
    const k = 1 / d;
    const r = r0 * k;
    const cx = POV_TARGET.x + (this.end.x - POV_TARGET.x) * f;
    const cy = POV_TARGET.y + (this.end.y - POV_TARGET.y) * f;

    // parallax: far layer barely moves, the field rushes past
    this.far.setScale(1 + (k - 1) * 0.05).setPosition(POV_VP.x + (cx - POV_TARGET.x) * 0.4, POV_VP.y + (cy - POV_TARGET.y) * 0.4);
    this.near.setScale(1 + (k - 1) * 0.42).setPosition(POV_VP.x + (cx - POV_TARGET.x), POV_VP.y + (cy - POV_TARGET.y) + (k - 1) * 4);

    // the target, using the closest pre-rendered size so it stays crisp
    let size: number = TARGET_SIZES[0];
    for (const s of TARGET_SIZES) if (Math.abs(Math.log(r / s)) < Math.abs(Math.log(r / size))) size = s;
    this.target.setTexture(size === 44 ? 'target' : `tgt${size}`).setScale(r / size).setPosition(cx, cy);

    // stand legs and earlier arrows (seen from behind)
    const g = this.world;
    g.clear();
    const lw = Math.max(1, r * 0.08);
    g.lineStyle(lw + 1, hex(C.ink), 1);
    g.lineBetween(cx - r * 0.45, cy + r * 0.5, cx - r * 0.75, cy + r * 1.75);
    g.lineBetween(cx + r * 0.45, cy + r * 0.5, cx + r * 0.75, cy + r * 1.75);
    g.lineStyle(lw, hex(C.wood), 1);
    g.lineBetween(cx - r * 0.45, cy + r * 0.5, cx - r * 0.75, cy + r * 1.75);
    g.lineBetween(cx + r * 0.45, cy + r * 0.5, cx + r * 0.75, cy + r * 1.75);
    const m = Math.max(1, r * 0.07);
    for (const h of this.hits) {
      const hx = cx + h.ux * r;
      const hy = cy + h.uy * r;
      g.fillStyle(hex(C.ink), 1);
      g.fillRect(hx - m, hy - m, m * 2 + 1, m * 2 + 1);
      g.fillStyle(hex(C.coral), 1);
      g.fillRect(hx - m, hy - m * 0.3, m * 2, Math.max(1, m * 0.6));
      g.fillRect(hx - m * 0.3, hy - m, Math.max(1, m * 0.6), m * 2);
    }

    // speed lines radiating from the target while the arrow flies
    const fx = this.fx;
    fx.clear();
    if (this.speedLines) {
      for (let i = 0; i < 22; i++) {
        const a = i * 2.399963 + (i % 3) * 0.4;
        const travel = ((time * 0.5 + i * 53) % 140) / 140;
        const inner = r * 1.25 + travel * 150;
        const len = 6 + travel * 26;
        fx.lineStyle(1, hex(i % 4 === 0 ? C.goldLight : C.cream), 0.25 + 0.55 * travel);
        fx.lineBetween(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner, cx + Math.cos(a) * (inner + len), cy + Math.sin(a) * (inner + len));
      }
    }

    // the arrow from behind: the camera chases it to its landing spot
    if (this.flyer.visible) {
      const e = Math.pow(f, 0.8);
      const sx = 124;
      const sy = 112;
      const tx = cx + this.landing.ux * r;
      const ty = cy + this.landing.uy * r;
      this.flyer
        .setPosition(sx + (tx - sx) * e, sy + (ty - sy) * e)
        .setScale(2.4 + (Math.max(0.55, r / 70) - 2.4) * e)
        .setRotation(time * 0.018);
    }

    // foreground: bow, hands, string, arrow — breathing, trembling, recoiling
    const breathe = Math.sin(time / 420) * 1.2;
    const jitter = this.tremble ? (Math.random() - 0.5) * this.tremble * 2 : 0;
    const drop = Math.max(Math.min(1, f * 2.6) ** 1.5, this.fgDrop ** 1.4) * 190;
    this.fg.setPosition(jitter, breathe + this.recoil * 7 + drop);
    this.fg.setAlpha(1 - Math.min(1, Math.max(f * 2.2, this.fgDrop * 1.3)));
    const dw = Math.max(0, this.draw);
    const hx = HAND_REST.x + (HAND_FULL.x - HAND_REST.x) * dw;
    const hy = HAND_REST.y + (HAND_FULL.y - HAND_REST.y) * dw;
    const fg = this.fgGfx;
    fg.clear();
    // sleeves
    fg.lineStyle(15, hex('#0f0b1c'), 1);
    fg.lineBetween(4, 186, FP_GRIP.x - 4, FP_GRIP.y + 6);
    fg.lineStyle(11, hex(C.purpleDark), 1);
    fg.lineBetween(4, 186, FP_GRIP.x - 4, FP_GRIP.y + 6);
    fg.lineStyle(3, hex(C.purple), 1);
    fg.lineBetween(6, 180, FP_GRIP.x - 7, FP_GRIP.y + 2);
    // leather bracer near the wrist
    fg.lineStyle(13, hex(C.woodDark), 1);
    fg.lineBetween(FP_GRIP.x - 14, FP_GRIP.y + 20, FP_GRIP.x - 9, FP_GRIP.y + 13);
    fg.lineStyle(17, hex('#0f0b1c'), 1);
    fg.lineBetween(hx + 34, 196, hx + 5, hy + 6);
    fg.lineStyle(13, hex(C.purpleDark), 1);
    fg.lineBetween(hx + 34, 196, hx + 5, hy + 6);
    fg.lineStyle(3, hex(C.purple), 1);
    fg.lineBetween(hx + 31, 192, hx + 3, hy + 3);
    // string: drawn to the hand, or snapping and vibrating after release
    const vibe = this.stringVibe;
    const midX = this.arrowNocked ? hx : (FP_TIPS.top.x + FP_TIPS.bottom.x) / 2 + vibe;
    const midY = this.arrowNocked ? hy : (FP_TIPS.top.y + FP_TIPS.bottom.y) / 2;
    fg.lineStyle(1, hex(dw > 0.7 ? C.white : C.cream), 1);
    fg.lineBetween(FP_TIPS.top.x, FP_TIPS.top.y, midX, midY);
    fg.lineBetween(midX, midY, FP_TIPS.bottom.x, FP_TIPS.bottom.y);
    // the nocked arrow, pointing down-range at the target
    if (this.arrowNocked) {
      const tipX = 115 - dw * 2;
      const tipY = 80 + dw * 6;
      fg.lineStyle(5, hex('#0f0b1c'), 1);
      fg.lineBetween(hx, hy, tipX, tipY);
      fg.lineStyle(3, hex(C.woodLight), 1);
      fg.lineBetween(hx, hy, tipX, tipY);
      fg.fillStyle(hex(C.steel), 1);
      fg.fillTriangle(tipX - 3, tipY + 2, tipX + 3, tipY + 2, tipX + (tipX - hx) * 0.08, tipY - 6);
      // fletching close to the eye
      fg.fillStyle(hex(C.coral), 1);
      fg.fillTriangle(hx - 1, hy - 2, hx - 9, hy - 16, hx - 3, hy - 14);
      fg.fillTriangle(hx + 1, hy - 2, hx + 9, hy - 15, hx + 4, hy - 14);
    }
    this.hand.setPosition(hx, hy).setVisible(this.arrowNocked || f < 0.05);
    this.dim.setAlpha(this.dimAmount);
  }
}
