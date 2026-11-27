import { useEffect, useRef } from 'react';
import {
  ARCHER_HAND,
  ARCHER_SHOULDER,
  BOW_GRIP,
  BOW_POS,
  SCENE_H,
  SCENE_W,
  TARGET,
  drawArcher,
  drawBackdrop,
  drawBow,
  drawCloud,
  drawTarget,
} from '@/art/sprites';
import { C } from '@/art/palette';
import { drawEmbeddedArrow, drawFlyingArrow } from '@/art/composite';
import { BOTTOM_TIP, DRAW_PULL, NOCK_Y, STRING_REST_X, TOP_TIP, arrivalAngle, flightPath } from '@/game/flight';
import { useReducedMotion } from '@/lib/prefs';

/**
 * Lightweight animated archery scene for the homepage (no Phaser download).
 * Purely decorative: the archer practises on a loop.
 */
export function HeroScene({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = SCENE_W;
    canvas.height = SCENE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const bg = drawBackdrop();
    const target = drawTarget(TARGET.R);
    const archer = drawArcher();
    const bow = drawBow();
    const clouds = [drawCloud(42, 15, 1), drawCloud(30, 11, 4), drawCloud(54, 17, 9)];
    const archerPos = { x: BOW_POS.x + BOW_GRIP.x - ARCHER_HAND.x, y: BOW_POS.y + BOW_GRIP.y - ARCHER_HAND.y };

    // practice routine: angles/radii that look like a decent round
    const routine = [
      { r: 0.55, a: -2.4 },
      { r: 0.3, a: 0.9 },
      { r: 0.82, a: 2.6 },
      { r: 0.04, a: -1.2 },
      { r: 0.6, a: 0.1 },
    ];
    const CYCLE = 2600;
    let embedded: { x: number; y: number; angle: number }[] = [];
    let shotIndex = -1;
    let raf = 0;
    let visible = true;
    const start = performance.now();

    const frame = (now: number) => {
      const t = Math.max(0, now - start);
      const cycle = Math.floor(t / CYCLE);
      const ph = (t % CYCLE) / CYCLE; // 0..1 within one shot
      if (cycle !== shotIndex) {
        // land the previous arrow
        if (shotIndex >= 0) {
          const prev = routine[shotIndex % routine.length];
          const tx = TARGET.x + Math.cos(prev.a) * prev.r * TARGET.R;
          const ty = TARGET.y + Math.sin(prev.a) * prev.r * TARGET.R;
          embedded.push({ x: tx, y: ty, angle: arrivalAngle(tx, ty) });
          if (embedded.length > routine.length) embedded = [];
        }
        shotIndex = cycle;
      }
      const shot = routine[shotIndex % routine.length];
      const tx = TARGET.x + Math.cos(shot.a) * shot.r * TARGET.R;
      const ty = TARGET.y + Math.sin(shot.a) * shot.r * TARGET.R;

      ctx.drawImage(bg.canvas, 0, 0);
      const cloudX = [30, 150, 230];
      const cloudY = [14, 34, 8];
      const speeds = [0.0035, 0.0048, 0.0027];
      clouds.forEach((c, i) => {
        const span = SCENE_W + c.w + 20;
        const x = ((cloudX[i] + t * speeds[i]) % span) - c.w - 10;
        ctx.drawImage(c.canvas, Math.round(x), cloudY[i]);
      });
      ctx.drawImage(target.canvas, Math.round(TARGET.x - target.w / 2), Math.round(TARGET.y - target.h / 2));
      for (const e of embedded) {
        ctx.fillStyle = C.ink;
        ctx.fillRect(Math.round(e.x) - 1, Math.round(e.y) - 1, 2, 2);
        drawEmbeddedArrow(ctx, e.x, e.y, e.angle);
      }
      ctx.drawImage(archer.canvas, archerPos.x, archerPos.y);
      ctx.drawImage(bow.canvas, BOW_POS.x, BOW_POS.y);

      // phases: 0–.3 draw, .3–.42 hold, .42–.62 flight, rest idle
      let draw = 0;
      if (ph < 0.3) draw = Math.sin((ph / 0.3) * (Math.PI / 2));
      else if (ph < 0.42) draw = 1;
      else if (ph < 0.46) draw = 1 - (ph - 0.42) / 0.04;
      const nx = Math.round(STRING_REST_X - draw * DRAW_PULL);
      ctx.strokeStyle = C.cream;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(TOP_TIP.x, TOP_TIP.y + 0.5);
      ctx.lineTo(nx + 0.5, NOCK_Y + 0.5);
      ctx.lineTo(BOTTOM_TIP.x, BOTTOM_TIP.y + 0.5);
      ctx.stroke();
      // drawing arm & hand
      const sx = archerPos.x + ARCHER_SHOULDER.x;
      const sy = archerPos.y + ARCHER_SHOULDER.y;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(nx - 1, NOCK_Y);
      ctx.stroke();
      ctx.strokeStyle = C.purpleDark;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(nx - 1, NOCK_Y);
      ctx.stroke();
      ctx.fillStyle = C.ink;
      ctx.fillRect(nx - 3, NOCK_Y - 2, 4, 4);
      ctx.fillStyle = '#f2c9a0';
      ctx.fillRect(nx - 2, NOCK_Y - 1, 2, 2);

      if (ph < 0.42) {
        drawFlyingArrow(ctx, nx + 23, NOCK_Y, 0);
      } else if (ph < 0.62) {
        const f = (ph - 0.42) / 0.2;
        const p = flightPath(tx, ty);
        const e = f * f;
        const pt = p.point(e);
        const d = p.derivative(e);
        drawFlyingArrow(ctx, pt.x, pt.y, Math.atan2(d.y, d.x));
      } else {
        ctx.fillStyle = C.ink;
        ctx.fillRect(Math.round(tx) - 1, Math.round(ty) - 1, 2, 2);
        drawEmbeddedArrow(ctx, tx, ty, arrivalAngle(tx, ty));
        if (ph < 0.7) {
          // tiny sparkle on impact
          const col = shot.r < 0.2 ? C.goldLight : C.white;
          ctx.fillStyle = col;
          const k = Math.round((ph - 0.62) * 60);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
            ctx.fillRect(Math.round(tx + dx * (3 + k)), Math.round(ty + dy * (3 + k)), 1, 1);
          }
        }
      }
      if (visible && !reduced) raf = requestAnimationFrame(frame);
    };

    const io = new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was && !reduced) raf = requestAnimationFrame(frame);
    });
    io.observe(canvas);
    raf = requestAnimationFrame(frame);
    if (reduced) {
      // static frame with a few arrows already in the target
      embedded = routine.slice(0, 4).map((s) => {
        const x = TARGET.x + Math.cos(s.a) * s.r * TARGET.R;
        const y = TARGET.y + Math.sin(s.a) * s.r * TARGET.R;
        return { x, y, angle: arrivalAngle(x, y) };
      });
    }
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [reduced]);

  return <canvas ref={ref} className={`pixel block w-full ${className}`} style={{ aspectRatio: `${SCENE_W} / ${SCENE_H}` }} aria-label="An archer practising at the ORBIA target" role="img" />;
}
