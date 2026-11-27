import { CURRENT_SCORING_VERSION } from '@core/scoring.ts';
import { C } from './palette';
import { ARROW_ENTRY_ORIGIN, ARROW_H, ARROW_HEAD, ARROW_W, TARGET, drawArrow, drawTarget } from './sprites';
import { raster, type Raster } from './pixel';
import { landingFor } from '@/game/landing';
import { arrivalAngle } from '@/game/flight';
import type { ResultCategory } from '@core/types.ts';

let arrowCache: Raster | null = null;
export function arrowSprite(): Raster {
  return (arrowCache ??= drawArrow());
}

/** Draw an arrow whose target-entry point sits at (x, y). */
export function drawEmbeddedArrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, alpha = 1) {
  const a = arrowSprite();
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angle);
  const ox = Math.round(ARROW_W * ARROW_ENTRY_ORIGIN);
  ctx.drawImage(a.canvas, 0, 0, ARROW_W - ARROW_HEAD, ARROW_H, -ox, -Math.floor(ARROW_H / 2), ARROW_W - ARROW_HEAD, ARROW_H);
  ctx.restore();
}

/** Draw a full flying arrow with its tip at (x, y). */
export function drawFlyingArrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number) {
  const a = arrowSprite();
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angle);
  ctx.drawImage(a.canvas, -ARROW_W, -Math.floor(ARROW_H / 2));
  ctx.restore();
}

export interface ShotLite {
  index: number;
  questionId: string;
  result: ResultCategory;
  error: number;
}

/**
 * The target with a day's shots, exactly where the game placed them. Misses are
 * marked outside the rim with a grey cross. Returns a low-res raster to scale up.
 */
export function renderTargetBoard(shots: ShotLite[], date: string, version = CURRENT_SCORING_VERSION, R = TARGET.R): Raster {
  const t = drawTarget(R);
  // room for misses (up to 1.58 R) plus the protruding arrow shaft
  const reach = Math.ceil(R * 1.58 + ARROW_W - ARROW_HEAD + 2);
  const size = reach * 2 + 8;
  const r = raster(size, size);
  const cx = size / 2;
  const cy = size / 2;
  r.ctx.drawImage(t.canvas, Math.round(cx - t.w / 2), Math.round(cy - t.h / 2));
  const sorted = [...shots].sort((a, b) => a.index - b.index);
  for (const s of sorted) {
    const L = landingFor(s, date, version);
    const x = cx + L.ux * R;
    const y = cy + L.uy * R;
    // angle as if fired from the game's bow toward this spot on the scene target
    const angle = arrivalAngle(TARGET.x + L.ux * TARGET.R, TARGET.y + L.uy * TARGET.R);
    if (L.hit) {
      r.ctx.fillStyle = C.ink;
      r.ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
      drawEmbeddedArrow(r.ctx, x, y, angle);
    } else {
      r.ctx.fillStyle = C.grayDark;
      const X = Math.round(x);
      const Y = Math.round(y);
      for (let k = -2; k <= 2; k++) {
        r.ctx.fillRect(X + k, Y + k, 1, 1);
        r.ctx.fillRect(X + k, Y - k, 1, 1);
      }
      drawEmbeddedArrow(r.ctx, x, y, angle, 0.45);
    }
  }
  return r;
}
