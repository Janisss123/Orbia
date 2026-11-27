import { CURRENT_SCORING_VERSION } from '@core/scoring.ts';
import Phaser from 'phaser';
import {
  ARCHER_HAND,
  ARCHER_SHOULDER,
  ARROW_H,
  ARROW_ENTRY_ORIGIN,
  ARROW_HEAD,
  ARROW_W,
  BOW_GRIP,
  BOW_POS,
  GROUND_Y,
  SCENE_H,
  SCENE_W,
  TARGET,
  drawArcher,
  drawArrow,
  drawBackdrop,
  drawBird,
  drawBow,
  drawCloud,
  drawGlow,
  drawParticle,
  drawSparkle,
  drawTarget,
} from '@/art/sprites';
import { C, RESULT_COLORS } from '@/art/palette';
import { sfx } from '@/audio/sfx';
import { landingFor } from './landing';
import { BOTTOM_TIP, DRAW_PULL, NOCK_Y, STRING_REST_X, TOP_TIP, arrivalAngle, flightPath } from './flight';
import type { ResultCategory } from '@core/types.ts';

export interface ShotSpec {
  index: number;
  questionId: string;
  result: ResultCategory;
  error: number;
}

export interface ShootOptions {
  fast: boolean;
  onImpact?: () => void;
}

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;

const ARCHER_POS = { x: BOW_POS.x + BOW_GRIP.x - ARCHER_HAND.x, y: BOW_POS.y + BOW_GRIP.y - ARCHER_HAND.y };

class RangeScene extends Phaser.Scene {
  draw = 0;
  reduced = false;
  date = '';
  version = CURRENT_SCORING_VERSION;
  private stringGfx!: Phaser.GameObjects.Graphics;
  private nocked!: Phaser.GameObjects.Image;
  private targetBox!: Phaser.GameObjects.Container;
  private tremble = 0;
  private readyResolve!: () => void;
  ready = new Promise<void>((r) => (this.readyResolve = r));

  constructor() {
    super('range');
  }

  create() {
    const add = (key: string, canvas: HTMLCanvasElement) => {
      if (!this.textures.exists(key)) this.textures.addCanvas(key, canvas);
    };
    add('backdrop', drawBackdrop().canvas);
    add('target', drawTarget(TARGET.R).canvas);
    add('bow', drawBow().canvas);
    add('arrow', drawArrow().canvas);
    add('archer', drawArcher().canvas);
    add('cloud0', drawCloud(42, 15, 1).canvas);
    add('cloud1', drawCloud(30, 11, 4).canvas);
    add('cloud2', drawCloud(54, 17, 9).canvas);
    add('bird0', drawBird(0).canvas);
    add('bird1', drawBird(1).canvas);
    add('sparkle', drawSparkle().canvas);
    add('glow', drawGlow(26, C.goldLight).canvas);
    for (const k of ['bullseye', 'extremely_close', 'close', 'far_away', 'completely_wrong', 'white', 'dust'] as const) {
      add(`p-${k}`, drawParticle(k).canvas);
    }

    this.add.image(0, 0, 'backdrop').setOrigin(0, 0);

    // drifting clouds
    const clouds: [string, number, number, number][] = [
      ['cloud0', 30, 14, 95000],
      ['cloud1', 150, 34, 70000],
      ['cloud2', 230, 8, 120000],
    ];
    for (const [key, x, y, dur] of clouds) {
      const img = this.add.image(x, y, key).setOrigin(0, 0).setAlpha(0.95);
      const span = SCENE_W + img.width + 20;
      const startT = (x + img.width) / span;
      this.tweens.add({
        targets: img,
        x: { from: -img.width - 10, to: SCENE_W + 10 },
        duration: dur,
        repeat: -1,
        onStart: (tw) => tw.seek(startT * dur),
      });
    }

    // occasional birds
    this.time.addEvent({
      delay: 9000,
      loop: true,
      startAt: 6000,
      callback: () => {
        if (this.reduced) return;
        const y = 14 + Math.random() * 30;
        const bird = this.add.sprite(-8, y, 'bird0');
        let f = 0;
        const flap = this.time.addEvent({ delay: 220, loop: true, callback: () => bird.setTexture(`bird${(f = 1 - f)}`) });
        this.tweens.add({
          targets: bird,
          x: SCENE_W + 8,
          y: y - 10 + Math.random() * 20,
          duration: 14000,
          onComplete: () => {
            flap.remove();
            bird.destroy();
          },
        });
      },
    });

    this.targetBox = this.add.container(TARGET.x, TARGET.y);
    this.targetBox.add(this.add.image(0, 0, 'target'));

    this.add.image(ARCHER_POS.x, ARCHER_POS.y, 'archer').setOrigin(0, 0);
    this.add.image(BOW_POS.x, BOW_POS.y, 'bow').setOrigin(0, 0);
    this.stringGfx = this.add.graphics();
    this.nocked = this.add.image(0, 0, 'arrow').setOrigin(1, 0.5);
    this.placeNocked();

    this.readyResolve();
  }

  update() {
    this.placeNocked();
    const g = this.stringGfx;
    g.clear();
    const nx = Math.round(STRING_REST_X - this.draw * DRAW_PULL + this.tremble);
    // bowstring
    g.lineStyle(1, hex(C.cream), 1);
    g.lineBetween(TOP_TIP.x, TOP_TIP.y, nx, NOCK_Y);
    g.lineBetween(nx, NOCK_Y, BOTTOM_TIP.x, BOTTOM_TIP.y);
    // drawing arm: sleeve from the shoulder to the string hand
    const sx = ARCHER_POS.x + ARCHER_SHOULDER.x;
    const sy = ARCHER_POS.y + ARCHER_SHOULDER.y;
    g.lineStyle(3, hex(C.ink), 1);
    g.lineBetween(sx, sy, nx - 1, NOCK_Y);
    g.lineStyle(1, hex(C.purpleDark), 1);
    g.lineBetween(sx, sy, nx - 1, NOCK_Y);
    // string hand
    g.fillStyle(hex(C.ink), 1);
    g.fillRect(nx - 3, NOCK_Y - 2, 4, 4);
    g.fillStyle(hex('#f2c9a0'), 1);
    g.fillRect(nx - 2, NOCK_Y - 1, 2, 2);
  }

  private placeNocked() {
    if (!this.nocked.visible) return;
    const nx = STRING_REST_X - this.draw * DRAW_PULL + this.tremble;
    this.nocked.setPosition(Math.round(nx + ARROW_W), NOCK_Y);
  }

  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((resolve) => {
      this.tweens.add({ ...config, onComplete: () => resolve() });
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, () => resolve()));
  }

  /** Place an embedded arrow without animation (restoring saved progress). */
  embed(shot: ShotSpec, angle?: number) {
    const L = landingFor(shot, this.date, this.version);
    if (!L.hit) return;
    const lx = L.ux * TARGET.R;
    const ly = L.uy * TARGET.R;
    const hole = this.add.rectangle(Math.round(lx), Math.round(ly), 2, 2, hex(C.ink)).setOrigin(0.5);
    const a = this.add.image(lx, ly, 'arrow').setOrigin(ARROW_ENTRY_ORIGIN, 0.5);
    a.setCrop(0, 0, ARROW_W - ARROW_HEAD, ARROW_H);
    this.targetBox.add(hole);
    a.setRotation(angle ?? arrivalAngle(L.ux * TARGET.R + TARGET.x, L.uy * TARGET.R + TARGET.y));
    this.targetBox.add(a);
  }

  setSpeed(scale: number) {
    this.tweens.timeScale = scale;
    this.time.timeScale = scale;
  }

  async shoot(pending: Promise<ShotSpec>, opts: ShootOptions) {
    const fast = opts.fast;
    const reduced = this.reduced;

    // 1–4. draw the string while the server scores the answer
    const drawMs = fast ? 160 : 560;
    sfx.draw(drawMs);
    this.nocked.setVisible(true).setRotation(0).setAlpha(1);
    const drawn = this.tween({ targets: this, draw: 1, duration: drawMs, ease: 'Sine.easeOut' });
    let shot: ShotSpec;
    try {
      [shot] = await Promise.all([pending, drawn]);
    } catch (e) {
      // request failed: ease the string back, keep the arrow nocked
      await drawn;
      await this.tween({ targets: this, draw: 0, duration: 260, ease: 'Sine.easeInOut' });
      throw e;
    }
    const L = landingFor(shot, this.date, this.version);
    const tx = TARGET.x + L.ux * TARGET.R;
    const ty = TARGET.y + L.uy * TARGET.R;

    // 5. anticipation
    if (!fast) {
      const shake = this.time.addEvent({ delay: 45, loop: true, callback: () => (this.tremble = Math.random() < 0.5 ? -0.5 : 0.5) });
      await this.wait(reduced ? 120 : 280);
      shake.remove();
      this.tremble = 0;
    }

    // 6. release
    sfx.release();
    const startX = this.nocked.x;
    const startY = this.nocked.y;
    this.nocked.setVisible(false);
    this.tweens.add({ targets: this, draw: 0, duration: 140, ease: 'Back.easeOut' });

    // 7–8. flight along an arc, rotating with the trajectory
    const path = flightPath(tx, ty);
    const flightMs = fast ? 230 : Math.round(Math.min(720, 380 + path.dist * 1.6));
    sfx.whoosh(flightMs);
    const arrow = this.add.image(startX, startY, 'arrow').setOrigin(1, 0.5);
    const trail = this.add.graphics();
    const trailPts: { x: number; y: number }[] = [];
    const prog = { t: 0 };
    await this.tween({
      targets: prog,
      t: 1,
      duration: flightMs,
      ease: 'Sine.easeIn',
      onUpdate: () => {
        const p = path.point(prog.t);
        const d = path.derivative(prog.t);
        arrow.setPosition(p.x, p.y).setRotation(Math.atan2(d.y, d.x));
        trailPts.push({ x: p.x, y: p.y });
        if (trailPts.length > 6) trailPts.shift();
        trail.clear();
        trailPts.forEach((q, i) => {
          trail.fillStyle(hex(C.white), (i + 1) / (trailPts.length + 2) * 0.7);
          trail.fillRect(Math.round(q.x - ARROW_W * Math.cos(arrow.rotation)), Math.round(q.y - ARROW_W * Math.sin(arrow.rotation)), 1, 1);
        });
      },
    });
    trail.destroy();
    const finalAngle = arrow.rotation;

    // 9–10. impact
    opts.onImpact?.();
    sfx.impact(shot.result);
    if (L.hit) {
      arrow.destroy();
      this.embed(shot, finalAngle);
      this.burst(tx, ty, shot.result);
      this.tweens.add({ targets: this.targetBox, x: TARGET.x + 1, duration: 40, yoyo: true, repeat: 1 });
      if (shot.result === 'bullseye') await this.bullseyeFx(tx, ty);
      else await this.wait(fast ? 120 : 380);
    } else {
      const onGround = ty >= GROUND_Y + 2;
      if (onGround) {
        arrow.setOrigin(ARROW_ENTRY_ORIGIN, 0.5).setPosition(tx, ty);
        arrow.setCrop(0, 0, ARROW_W - ARROW_HEAD, ARROW_H);
        this.dust(tx, ty);
        this.tweens.add({ targets: arrow, alpha: 0, delay: 1700, duration: 500, onComplete: () => arrow.destroy() });
      } else {
        const d = path.derivative(1);
        const len = Math.hypot(d.x, d.y);
        this.tweens.add({
          targets: arrow,
          x: tx + (d.x / len) * 26,
          y: ty + (d.y / len) * 26,
          alpha: 0,
          scale: 0.6,
          duration: 260,
          onComplete: () => arrow.destroy(),
        });
        this.dust(tx, ty, true);
      }
      await this.wait(fast ? 120 : 420);
    }
  }

  private burst(x: number, y: number, result: ResultCategory) {
    const n = this.reduced ? 6 : result === 'bullseye' ? 34 : 16;
    const em = this.add.particles(x, y, `p-${result}`, {
      speed: { min: 25, max: result === 'bullseye' ? 110 : 70 },
      angle: { min: 0, max: 360 },
      gravityY: 140,
      lifespan: { min: 380, max: 820 },
      alpha: { start: 1, end: 0 },
      emitting: false,
    });
    em.explode(n);
    this.time.delayedCall(1200, () => em.destroy());
    // colour ring pulse
    const ring = this.add.graphics();
    const col = hex(RESULT_COLORS[result].light);
    const state = { r: 2, a: 1 };
    this.tweens.add({
      targets: state,
      r: result === 'bullseye' ? 26 : 12,
      a: 0,
      duration: 420,
      ease: 'Quad.easeOut',
      onUpdate: () => {
        ring.clear();
        ring.lineStyle(1, col, state.a);
        ring.strokeCircle(x, y, state.r);
      },
      onComplete: () => ring.destroy(),
    });
  }

  private async bullseyeFx(x: number, y: number) {
    const glow = this.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.9).setScale(0.4);
    this.tweens.add({ targets: glow, scale: 1.5, alpha: 0, duration: 1100, ease: 'Quad.easeOut', onComplete: () => glow.destroy() });
    if (!this.reduced) {
      this.cameras.main.shake(260, 0.012);
      this.cameras.main.flash(140, 255, 236, 170);
      const sp = this.add.particles(x, y, 'sparkle', {
        speed: { min: 30, max: 95 },
        angle: { min: 0, max: 360 },
        lifespan: { min: 500, max: 1000 },
        scale: { start: 1, end: 0.2 },
        gravityY: 40,
        emitting: false,
      });
      sp.explode(12);
      const white = this.add.particles(x, y, 'p-white', {
        speed: { min: 40, max: 130 },
        angle: { min: 0, max: 360 },
        lifespan: 500,
        alpha: { start: 1, end: 0 },
        emitting: false,
      });
      white.explode(14);
      this.time.delayedCall(1300, () => {
        sp.destroy();
        white.destroy();
      });
    }
    await this.wait(720);
  }

  private dust(x: number, y: number, air = false) {
    const em = this.add.particles(x, y, air ? 'p-completely_wrong' : 'p-dust', {
      speed: { min: 10, max: 45 },
      angle: air ? { min: 0, max: 360 } : { min: 200, max: 340 },
      gravityY: air ? 20 : 90,
      lifespan: { min: 400, max: 800 },
      alpha: { start: 0.9, end: 0 },
      emitting: false,
    });
    em.explode(this.reduced ? 5 : 12);
    const em2 = this.add.particles(x, y, 'p-completely_wrong', {
      speed: { min: 8, max: 30 },
      angle: { min: 180, max: 360 },
      lifespan: 700,
      alpha: { start: 0.8, end: 0 },
      emitting: false,
    });
    em2.explode(this.reduced ? 3 : 8);
    this.time.delayedCall(1000, () => {
      em.destroy();
      em2.destroy();
    });
  }
}

/** React-facing wrapper around one Phaser game instance. */
export class ArcheryGame {
  private constructor(
    private game: Phaser.Game,
    private scene: RangeScene,
  ) {}

  static async create(parent: HTMLElement, opts: { date: string; scoringVersion: string; reducedMotion: boolean }) {
    const scene = new RangeScene();
    scene.date = opts.date;
    scene.version = opts.scoringVersion;
    scene.reduced = opts.reducedMotion;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: SCENE_W,
      height: SCENE_H,
      pixelArt: true,
      roundPixels: true,
      backgroundColor: C.skyMid,
      banner: false,
      audio: { noAudio: true },
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      fps: { target: 60, smoothStep: true },
      scene,
    });
    await scene.ready;
    return new ArcheryGame(game, scene);
  }

  setDate(date: string, scoringVersion: string) {
    this.scene.date = date;
    this.scene.version = scoringVersion;
  }

  restore(shots: ShotSpec[]) {
    for (const s of shots) this.scene.embed(s);
  }

  /** Fire at a shot that may still be resolving (the bow draws in the meantime). */
  async shoot(shot: ShotSpec | Promise<ShotSpec>, opts: ShootOptions) {
    try {
      await this.scene.shoot(Promise.resolve(shot), opts);
    } finally {
      this.scene.setSpeed(1);
    }
  }

  /** Speed up the shot in progress (tap to skip). */
  skip() {
    this.scene.setSpeed(6);
  }

  destroy() {
    this.game.destroy(true);
  }
}
