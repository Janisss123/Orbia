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
  BOW_H,
  BOW_W,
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
import { PovRig } from './PovRig';
import { FlightRig } from './FlightRig';

/** How long the camera rides with the arrow. */
export const FLIGHT_MS = 2400;
import { BOTTOM_TIP, DRAW_PULL, IMPACT_ZOOM_HIT, IMPACT_ZOOM_MISS, NOCK_Y, STRING_REST_X, TOP_TIP, arrivalAngle, flightPath, impactFraming } from './flight';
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

/**
 * Cinematic shot state machine:
 * idle → zoom (third-person push-in) → aim (first-person draw) → release
 *      → follow (chase cam) → impact (close-up on the real target) → return → idle
 */
export type CinePhase = 'idle' | 'zoom' | 'aim' | 'release' | 'follow' | 'impact' | 'return';

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;

const ARCHER_POS = { x: BOW_POS.x + BOW_GRIP.x - ARCHER_HAND.x, y: BOW_POS.y + BOW_GRIP.y - ARCHER_HAND.y };

class RangeScene extends Phaser.Scene {
  draw = 0;
  reduced = false;
  date = '';
  version = CURRENT_SCORING_VERSION;
  private stringGfx!: Phaser.GameObjects.Graphics;
  private nocked!: Phaser.GameObjects.Image;
  private bow!: Phaser.GameObjects.Image;
  private vignette!: Phaser.GameObjects.Rectangle;
  /** Current playback speed (1 normally, >1 while skipping). */
  private speed = 1;
  private pov!: PovRig;
  private flight!: FlightRig;
  /** Current stage of the cinematic shot. */
  phase: CinePhase = 'idle';
  /** Landing offsets of arrows already in the target (for the first-person view). */
  private landed: { ux: number; uy: number }[] = [];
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
    add('archer0', drawArcher(0).canvas);
    add('archer1', drawArcher(1).canvas);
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

    // the archer's cape sways in the breeze
    const archer = this.add.image(ARCHER_POS.x, ARCHER_POS.y, 'archer0').setOrigin(0, 0);
    if (!this.reduced) {
      let f = 0;
      this.time.addEvent({ delay: 520, loop: true, callback: () => archer.setTexture(`archer${(f = 1 - f)}`) });
    }
    // bow pivots on its grip side so the limbs can flex under tension
    this.bow = this.add.image(BOW_POS.x + BOW_W, BOW_POS.y + BOW_H / 2, 'bow').setOrigin(1, 0.5);
    this.stringGfx = this.add.graphics();

    // drifting petals for atmosphere
    if (!this.reduced) {
      const petals = this.add.particles(0, 0, 'p-white', {
        x: { min: -10, max: 0 },
        y: { min: 10, max: 100 },
        speedX: { min: 10, max: 22 },
        speedY: { min: -2, max: 5 },
        lifespan: 16000,
        frequency: 1400,
        alpha: { start: 0.75, end: 0.2 },
        scale: { min: 0.5, max: 1 },
      });
      petals.setDepth(5);
    }
    this.vignette = this.add.rectangle(-SCENE_W, -SCENE_H, SCENE_W * 3, SCENE_H * 3, hex('#0f0b1c'), 1).setOrigin(0, 0).setAlpha(0).setDepth(6).setScrollFactor(0);
    this.cameras.main.setBounds(0, 0, SCENE_W, SCENE_H);
    this.pov = new PovRig(this);
    this.flight = new FlightRig(this);
    this.nocked = this.add.image(0, 0, 'arrow').setOrigin(1, 0.5);
    this.placeNocked();

    this.readyResolve();
  }

  update(time: number) {
    this.pov.update(time);
    this.flight.update(time);
    this.placeNocked();
    const g = this.stringGfx;
    g.clear();
    const nx = Math.round(STRING_REST_X - this.draw * DRAW_PULL + this.tremble);
    // limbs flex as the string is drawn; tips move inward with them
    const flex = 1 - 0.14 * Math.max(0, this.draw);
    this.bow.setScale(flex, 1 - 0.03 * Math.max(0, this.draw));
    const right = BOW_POS.x + BOW_W;
    const tipX = (x: number) => right - (right - x) * flex;
    const sq = 0.03 * Math.max(0, this.draw) * (BOW_H / 2);
    // bowstring glows with tension
    g.lineStyle(1, hex(this.draw > 0.6 ? C.white : C.cream), 1);
    g.lineBetween(tipX(TOP_TIP.x), TOP_TIP.y + sq, nx, NOCK_Y);
    g.lineBetween(nx, NOCK_Y, tipX(BOTTOM_TIP.x), BOTTOM_TIP.y - sq);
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
  embed(shot: ShotSpec, angle?: number): Phaser.GameObjects.Image | null {
    const L = landingFor(shot, this.date, this.version);
    if (!L.hit) return null;
    const lx = L.ux * TARGET.R;
    const ly = L.uy * TARGET.R;
    const hole = this.add.rectangle(Math.round(lx), Math.round(ly), 2, 2, hex(C.ink)).setOrigin(0.5);
    this.landed.push({ ux: L.ux, uy: L.uy });
    const a = this.add.image(lx, ly, 'arrow').setOrigin(ARROW_ENTRY_ORIGIN, 0.5);
    a.setCrop(0, 0, ARROW_W - ARROW_HEAD, ARROW_H);
    this.targetBox.add(hole);
    a.setRotation(angle ?? arrivalAngle(L.ux * TARGET.R + TARGET.x, L.uy * TARGET.R + TARGET.y));
    this.targetBox.add(a);
    return a;
  }

  /** The thwack: a quivering shaft after it buries itself. */
  private wobble(img: Phaser.GameObjects.Image) {
    if (this.reduced) return;
    const base = img.rotation;
    const s = { t: 0 };
    this.tweens.add({
      targets: s,
      t: 1,
      duration: 520,
      onUpdate: () => img.setRotation(base + 0.2 * Math.sin(s.t * 34) * (1 - s.t) ** 2),
      onComplete: () => img.setRotation(base),
    });
  }

  /** A few frames of near-freeze on impact so the hit lands with weight. */
  private hitStop(ms: number) {
    if (this.reduced) return;
    this.tweens.timeScale = 0.04;
    this.time.timeScale = 0.04;
    window.setTimeout(() => {
      this.tweens.timeScale = this.speed;
      this.time.timeScale = this.speed;
    }, ms);
  }

  private shake(result: ResultCategory) {
    if (this.reduced) return;
    const amt: Record<ResultCategory, number> = { bullseye: 0.014, extremely_close: 0.007, close: 0.005, far_away: 0.004, completely_wrong: 0.003 };
    this.cameras.main.shake(result === 'bullseye' ? 300 : 140, amt[result]);
  }

  setSpeed(scale: number) {
    this.speed = scale;
    this.tweens.timeScale = scale;
    this.time.timeScale = scale;
  }

  async shoot(pending: Promise<ShotSpec>, opts: ShootOptions) {
    // callers still see the rejection; this only stops it being reported as unhandled
    pending.catch(() => undefined);
    this.settleCamera();
    // fast mode and reduced motion keep the short third-person shot
    if (opts.fast || this.reduced) return this.shootClassic(pending, opts);
    return this.shootCinematic(pending, opts);
  }

  /** Snap any in-progress camera move back to the resting full view. */
  private settleCamera() {
    const cam = this.cameras.main;
    cam.zoomEffect.reset();
    cam.panEffect.reset();
    cam.setZoom(1);
    cam.centerOn(SCENE_W / 2, SCENE_H / 2);
    this.pov.finish();
    this.flight.finish();
    this.phase = 'idle';
  }

  private async shootCinematic(pending: Promise<ShotSpec>, opts: ShootOptions) {
    const cam = this.cameras.main;

    // ① ZOOM — push in on the archer as they raise the bow (~0.5 s)
    this.phase = 'zoom';
    sfx.zoomIn();
    this.nocked.setVisible(true).setRotation(0).setAlpha(1);
    const archerFocus = { x: BOW_POS.x + BOW_GRIP.x - 4, y: BOW_POS.y + BOW_GRIP.y - 6 };
    cam.zoomTo(2.3, 480, 'Sine.easeInOut', true);
    cam.pan(archerFocus.x, archerFocus.y, 480, 'Sine.easeInOut', true);
    this.tweens.add({ targets: this, draw: 0.45, duration: 480, ease: 'Sine.easeInOut' });
    await this.wait(480);

    // ② AIM — cut into the archer's eyes and draw to full tension (~0.6 s)
    this.phase = 'aim';
    cam.zoomEffect.reset();
    cam.panEffect.reset();
    cam.setZoom(1);
    cam.centerOn(SCENE_W / 2, SCENE_H / 2);
    cam.flash(110, 15, 11, 28);
    this.draw = 0;
    this.pov.begin([...this.landed]);
    sfx.draw(600);
    const drawn = this.tween({ targets: this.pov, draw: 1, duration: 600, ease: 'Cubic.easeOut' });
    let shot: ShotSpec;
    try {
      [shot] = await Promise.all([pending, drawn]);
    } catch (e) {
      // the answer didn't go through: ease off and step back out
      await drawn;
      await this.tween({ targets: this.pov, draw: 0.1, duration: 220 });
      this.settleCamera();
      this.draw = 0;
      throw e;
    }
    const L = landingFor(shot, this.date, this.version);
    const zoom = L.hit ? IMPACT_ZOOM_HIT : IMPACT_ZOOM_MISS;
    const framing = impactFraming(zoom);
    this.pov.aimAt({ ux: L.ux, uy: L.uy }, framing);
    const tx = TARGET.x + L.ux * TARGET.R;
    const ty = TARGET.y + L.uy * TARGET.R;

    // ③ RELEASE — hold your breath… then snap (~0.4 s)
    this.phase = 'release';
    this.tweens.add({ targets: this.pov, dimAmount: 0.28, duration: 160 });
    this.pov.tremble = 1;
    await this.wait(170);
    this.pov.tremble = 0;
    sfx.release();
    this.pov.release();
    this.pov.dimAmount = 0;
    cam.shake(110, 0.01);
    this.tweens.add({ targets: this.pov, recoil: 1, duration: 60, yoyo: true, ease: 'Quad.easeOut' });
    const vibe = { v: 1 };
    this.tweens.add({
      targets: vibe,
      v: 0,
      duration: 380,
      onUpdate: () => (this.pov.stringVibe = Math.sin(vibe.v * 40) * vibe.v * 7),
    });
    await this.wait(90);

    // ④ FOLLOW — the arrow-cam: ride with the arrow down the range (~2.4 s)
    this.phase = 'follow';
    this.pov.enterFlight();
    this.tweens.add({ targets: this.pov, fgDrop: 1, duration: 320, ease: 'Quad.easeIn' });
    this.flight.begin({ result: shot.result, landing: { ux: L.ux, uy: L.uy }, end: framing, hits: [...this.landed], reduced: this.reduced });
    sfx.flight(FLIGHT_MS, shot.result);
    await this.tween({ targets: this.flight, t: 1, duration: FLIGHT_MS, ease: 'Linear' });
    this.flight.finish();

    // ⑤ IMPACT — cut to the real target at exactly the same framing
    this.phase = 'impact';
    this.pov.finish();
    cam.setZoom(zoom);
    cam.centerOn(TARGET.x, TARGET.y);
    this.draw = 0;
    this.nocked.setVisible(false);
    const tint = RESULT_COLORS[shot.result].light;
    const rgb = Phaser.Display.Color.HexStringToColor(tint);
    cam.flash(shot.result === 'bullseye' ? 220 : 120, rgb.red, rgb.green, rgb.blue);
    opts.onImpact?.();
    sfx.impact(shot.result);
    this.hitStop(shot.result === 'bullseye' ? 140 : 70);
    this.shake(shot.result);
    if (L.hit) {
      const stuck = this.embed(shot, arrivalAngle(tx, ty));
      if (stuck) this.wobble(stuck);
      this.burst(tx, ty, shot.result);
      this.shockwave(tx, ty, shot.result);
      this.tweens.add({ targets: this.targetBox, x: TARGET.x + 2, duration: 35, yoyo: true, repeat: 1 });
      if (shot.result === 'bullseye') await this.bullseyeFx(tx, ty);
      else await this.wait(shot.result === 'extremely_close' ? 620 : 520);
    } else {
      // a miss: show where it went, and let the camera drift after it
      const arrow = this.add.image(tx, ty, 'arrow').setOrigin(ARROW_ENTRY_ORIGIN, 0.5).setRotation(arrivalAngle(tx, ty));
      if (ty >= GROUND_Y + 2) {
        arrow.setCrop(0, 0, ARROW_W - ARROW_HEAD, ARROW_H);
        this.wobble(arrow);
        this.dust(tx, ty);
        this.tweens.add({ targets: arrow, alpha: 0, delay: 1900, duration: 500, onComplete: () => arrow.destroy() });
      } else {
        this.tweens.add({ targets: arrow, x: tx - 30, y: ty - 4, alpha: 0, scale: 0.5, duration: 380, onComplete: () => arrow.destroy() });
        this.dust(tx, ty, true);
      }
      cam.zoomTo(1.35, 420, 'Sine.easeOut', true);
      cam.pan(tx + 10, ty, 420, 'Sine.easeOut', true);
      await this.wait(720);
    }

    // ⑥ RETURN — glide back to the full range while the result is revealed
    this.phase = 'return';
    cam.zoomTo(1, 560, 'Sine.easeInOut', true);
    cam.pan(SCENE_W / 2, SCENE_H / 2, 560, 'Sine.easeInOut', true, (_c: Phaser.Cameras.Scene2D.Camera, p: number) => {
      if (p >= 1 && this.phase === 'return') {
        this.phase = 'idle';
        this.nocked.setVisible(true);
      }
    });
  }

  /** Expanding pixel ring(s) from the point of impact. */
  private shockwave(x: number, y: number, result: ResultCategory) {
    if (this.reduced || result === 'far_away' || result === 'completely_wrong') return;
    const rings = result === 'bullseye' ? 3 : 1;
    for (let i = 0; i < rings; i++) {
      const g = this.add.graphics();
      const st = { r: 3, a: 1 };
      this.tweens.add({
        targets: st,
        r: result === 'bullseye' ? 60 + i * 18 : 22,
        a: 0,
        delay: i * 90,
        duration: result === 'bullseye' ? 650 : 380,
        ease: 'Cubic.easeOut',
        onUpdate: () => {
          g.clear();
          g.lineStyle(result === 'bullseye' ? 3 - i : 2, hex(result === 'bullseye' ? C.goldLight : C.purpleLight), st.a);
          g.strokeCircle(x, y, st.r);
        },
        onComplete: () => g.destroy(),
      });
    }
  }

  private async shootClassic(pending: Promise<ShotSpec>, opts: ShootOptions) {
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

    // 5. anticipation: the world dims, the string trembles
    if (!fast) {
      this.tweens.add({ targets: this.vignette, alpha: reduced ? 0 : 0.22, duration: 220 });
      const shake = this.time.addEvent({ delay: 45, loop: true, callback: () => (this.tremble = Math.random() < 0.5 ? -0.5 : 0.5) });
      await this.wait(reduced ? 120 : 300);
      shake.remove();
      this.tremble = 0;
    }
    this.tweens.add({ targets: this.vignette, alpha: 0, duration: 90 });

    // 6. release
    sfx.release();
    const startX = this.nocked.x;
    const startY = this.nocked.y;
    this.nocked.setVisible(false);
    // the string snaps forward and vibrates
    this.tweens.add({ targets: this, draw: 0, duration: 420, ease: 'Elastic.easeOut', easeParams: [1.2, 0.25] });
    this.tweens.add({ targets: this.bow, x: this.bow.x - 2, duration: 50, yoyo: true, ease: 'Quad.easeOut' });
    if (!reduced) {
      const puff = this.add.particles(startX - ARROW_W, startY, 'p-white', {
        speed: { min: 8, max: 30 },
        angle: { min: 120, max: 240 },
        lifespan: 260,
        alpha: { start: 0.9, end: 0 },
        emitting: false,
      });
      puff.explode(6);
      this.time.delayedCall(500, () => puff.destroy());
    }

    // 7–8. flight along an arc, rotating with the trajectory
    const path = flightPath(tx, ty);
    const flightMs = fast ? 220 : Math.round(Math.min(640, 340 + path.dist * 1.4));
    sfx.whoosh(flightMs);
    const arrow = this.add.image(startX, startY, 'arrow').setOrigin(1, 0.5);
    const trail = this.add.graphics();
    const trailPts: { x: number; y: number }[] = [];
    const prog = { t: 0 };
    await this.tween({
      targets: prog,
      t: 1,
      duration: flightMs,
      // leaves the bow fast, carries its speed to the target
      ease: (t: number) => 1 - (1 - t) ** 1.4,
      onUpdate: () => {
        const p = path.point(prog.t);
        const d = path.derivative(prog.t);
        arrow.setPosition(p.x, p.y).setRotation(Math.atan2(d.y, d.x));
        const tail = { x: p.x - ARROW_W * Math.cos(arrow.rotation), y: p.y - ARROW_W * Math.sin(arrow.rotation) };
        trailPts.push(tail);
        if (trailPts.length > 9) trailPts.shift();
        trail.clear();
        for (let i = 1; i < trailPts.length; i++) {
          trail.lineStyle(1, hex(C.white), (i / trailPts.length) * 0.65);
          trail.lineBetween(trailPts[i - 1].x, trailPts[i - 1].y, trailPts[i].x, trailPts[i].y);
        }
      },
    });
    trail.destroy();
    const finalAngle = arrow.rotation;

    // 9–10. impact
    opts.onImpact?.();
    sfx.impact(shot.result);
    this.hitStop(shot.result === 'bullseye' ? 110 : 60);
    this.shake(shot.result);
    if (L.hit) {
      arrow.destroy();
      const stuck = this.embed(shot, finalAngle);
      if (stuck) this.wobble(stuck);
      this.burst(tx, ty, shot.result);
      this.tweens.add({ targets: this.targetBox, x: TARGET.x + 2, duration: 35, yoyo: true, repeat: 1 });
      if (shot.result === 'bullseye') await this.bullseyeFx(tx, ty);
      else await this.wait(fast ? 140 : 420);
    } else {
      const onGround = ty >= GROUND_Y + 2;
      if (onGround) {
        arrow.setOrigin(ARROW_ENTRY_ORIGIN, 0.5).setPosition(tx, ty);
        arrow.setCrop(0, 0, ARROW_W - ARROW_HEAD, ARROW_H);
        this.wobble(arrow);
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
    // straw chips knocked out of the boss
    const chips = this.add.particles(x, y, 'p-dust', {
      speed: { min: 20, max: 60 },
      angle: { min: 160, max: 300 },
      gravityY: 220,
      lifespan: { min: 300, max: 600 },
      emitting: false,
    });
    chips.explode(this.reduced ? 2 : 7);
    // a one-frame white spark at the point of entry
    const spark = this.add.image(x, y, 'sparkle').setScale(1.6);
    this.tweens.add({ targets: spark, scale: 0, angle: 90, duration: 180, onComplete: () => spark.destroy() });
    this.time.delayedCall(1200, () => {
      em.destroy();
      chips.destroy();
    });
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
      this.cameras.main.flash(160, 255, 236, 170);
      // sunburst rays behind the gold
      const rays = this.add.graphics({ x, y }).setBlendMode(Phaser.BlendModes.ADD);
      rays.fillStyle(hex(C.goldLight), 0.55);
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI * 2;
        rays.fillTriangle(0, 0, Math.cos(a0) * 70, Math.sin(a0) * 70, Math.cos(a0 + 0.16) * 70, Math.sin(a0 + 0.16) * 70);
      }
      rays.setScale(0.2);
      this.tweens.add({ targets: rays, scale: 1.1, angle: 40, alpha: 0, duration: 1000, ease: 'Quad.easeOut', onComplete: () => rays.destroy() });
      // golden confetti rain
      const rain = this.add.particles(0, -4, 'p-bullseye', {
        x: { min: 100, max: 240 },
        speedY: { min: 30, max: 70 },
        speedX: { min: -15, max: 15 },
        gravityY: 40,
        lifespan: 1800,
        quantity: 2,
        frequency: 25,
        rotate: { min: 0, max: 360 },
      });
      this.time.delayedCall(500, () => rain.stop());
      this.time.delayedCall(2600, () => rain.destroy());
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
    this.scene.setSpeed(16);
  }

  /** Current cinematic stage (for tests and debugging). */
  get phase() {
    return this.scene.phase;
  }

  destroy() {
    this.game.destroy(true);
  }
}
