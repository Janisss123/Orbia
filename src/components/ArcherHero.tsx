import { useEffect, useRef, useState } from 'react';
import { ARCHER_HAND, ARCHER_SHOULDER, BOW_GRIP, BOW_TIPS, drawArcher, drawArrow, drawBow, drawTarget } from '@/art/sprites';
import { C } from '@/art/palette';
import { bayer, disc, noise, px, raster, type Raster } from '@/art/pixel';
import { useReducedMotion } from '@/lib/prefs';
import { sfx, unlockAudio } from '@/audio/sfx';

/** Low-res stage; everything is drawn at 1 art pixel = 1 canvas pixel. */
const W = 112;
const H = 84;
const BOW_AT = { x: 46, y: 24 };
const ARCHER_AT = { x: BOW_AT.x + BOW_GRIP.x - ARCHER_HAND.x, y: BOW_AT.y + BOW_GRIP.y - ARCHER_HAND.y };
const TGT = { x: 98, y: 52, R: 6 };

function drawDusk(): Raster {
  const r = raster(W, H);
  const bands = ['#1b1430', '#2a2046', '#4a3b74', '#7b5aa6', '#d9809a', '#f2b48a'];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const f = (y / 62) * (bands.length - 1);
      const i = Math.min(bands.length - 1, Math.floor(f));
      const t = f - i;
      px(r, x, y, t > bayer(x, y) && i < bands.length - 1 ? bands[i + 1] : bands[i]);
    }
  // moon
  disc(r, 20, 14, 5, '#fff1c2');
  disc(r, 22, 12, 4.2, '#2a2046');
  // mountains
  for (let x = 0; x < W; x++) {
    const top = Math.round(54 - 9 * Math.sin(x * 0.07 + 1.2) - 4 * Math.sin(x * 0.19));
    for (let y = top; y < H; y++) px(r, x, y, y < top + 1 ? '#8b86c2' : '#5a4f8f');
  }
  for (let x = 0; x < W; x++) {
    const top = Math.round(62 - 4 * Math.sin(x * 0.11 + 3));
    for (let y = top; y < H; y++) px(r, x, y, '#3d356a');
  }
  // the grassy knoll the archer stands on
  for (let y = 62; y < H; y++)
    for (let x = 0; x < W; x++) {
      const hill = 70 + ((x - 46) / 46) ** 2 * 10;
      if (y < hill) continue;
      let col: string = y < hill + 1.5 ? C.grassLight : (x + y) % 9 === 0 ? C.grassDeep : C.grass;
      if (y > hill + 6 && bayer(x, y) > 0.55) col = C.grassDark;
      px(r, x, y, col);
    }
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(noise(i, 4) * W);
    const hill = 70 + ((x - 46) / 46) ** 2 * 10;
    px(r, x, Math.round(hill) - 1, C.grassDeep);
    if (i % 5 === 0) px(r, x + 1, Math.round(hill) - 1, [C.goldLight, C.coral, C.purpleLight][i % 3]);
  }
  // a distant target on a stand, waiting
  const t = drawTarget(TGT.R);
  r.ctx.drawImage(t.canvas, Math.round(TGT.x - t.w / 2), Math.round(TGT.y - t.h / 2));
  for (const dx of [-3, 3]) {
    r.ctx.fillStyle = C.woodDark;
    r.ctx.fillRect(TGT.x + dx, TGT.y + 5, 1, 9);
  }
  return r;
}

/**
 * The homepage's hero: a large, idle-animated archer that is also the biggest
 * Play button on the page. Hover or touch makes them draw; a tap looses an
 * arrow at the distant target and opens the Daily game.
 */
export function ArcherHero({ onPlay, label }: { onPlay: () => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const [hot, setHot] = useState(false);
  const hotRef = useRef(false);
  const firing = useRef<number | null>(null);
  hotRef.current = hot;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const bg = drawDusk();
    const archers = [drawArcher(0), drawArcher(1)];
    const bow = drawBow();
    const arrow = drawArrow();
    const stars = Array.from({ length: 22 }, (_, i) => ({ x: Math.floor(noise(i, 9) * W), y: Math.floor(noise(i, 10) * 44), p: noise(i, 11) * 6 }));
    const flies = Array.from({ length: 9 }, (_, i) => ({ x: noise(i, 12) * W, y: 50 + noise(i, 13) * 28, p: noise(i, 14) * 10 }));
    let draw = 0;
    let raf = 0;
    const t0 = performance.now();

    const frame = (now: number) => {
      const t = Math.max(0, now - t0) / 1000;
      ctx.drawImage(bg.canvas, 0, 0);
      // twinkling stars and drifting fireflies
      for (const s of stars) {
        if (Math.sin(t * 2 + s.p) > -0.3) {
          ctx.fillStyle = Math.sin(t * 3 + s.p) > 0.6 ? C.white : '#c9c0ef';
          ctx.fillRect(s.x, s.y, 1, 1);
        }
      }
      for (const f of flies) {
        const fx = (f.x + Math.sin(t * 0.7 + f.p) * 6 + t * 2) % W;
        const fy = f.y + Math.sin(t * 1.3 + f.p) * 3;
        if (Math.sin(t * 2.5 + f.p) > 0) {
          ctx.fillStyle = C.goldLight;
          ctx.fillRect(Math.round(fx), Math.round(fy), 1, 1);
        }
      }

      // draw the bow while hovered; loose it when firing
      const firingAt = firing.current;
      const target = firingAt !== null ? 0 : hotRef.current ? 1 : 0.08 + Math.sin(t * 1.6) * 0.04;
      draw += (target - draw) * (firingAt !== null ? 0.6 : 0.16);
      const breathe = reduced ? 0 : Math.round(Math.sin(t * 1.9) * 0.6);

      // golden halo when the archer is ready to play
      if (hotRef.current || firingAt !== null) {
        for (let y = ARCHER_AT.y - 6; y < ARCHER_AT.y + 52; y++)
          for (let x = ARCHER_AT.x - 8; x < BOW_AT.x + 24; x++) {
            const d = Math.hypot((x - (ARCHER_AT.x + 18)) / 22, (y - (ARCHER_AT.y + 22)) / 30);
            if (d < 1 && (1 - d) * 0.9 > bayer(x, y) + 0.25) {
              ctx.fillStyle = 'rgba(246,196,69,0.35)';
              ctx.fillRect(x, y, 1, 1);
            }
          }
      }

      const ay = ARCHER_AT.y + breathe;
      const by = BOW_AT.y + breathe;
      ctx.drawImage(archers[reduced ? 0 : Math.floor(t / 0.52) % 2].canvas, ARCHER_AT.x, ay);
      // blink, and every few seconds a glance toward you
      const blink = !reduced && t % 4.3 < 0.12;
      const glance = !reduced && t % 7 > 5.6;
      if (blink || glance) {
        ctx.fillStyle = '#f2c9a0';
        ctx.fillRect(ARCHER_AT.x + 15, ay + 7, 1, 1);
        if (glance && !blink) {
          ctx.fillStyle = C.ink;
          ctx.fillRect(ARCHER_AT.x + 14, ay + 7, 1, 1);
        }
      }
      ctx.drawImage(bow.canvas, BOW_AT.x, by);
      const topTip = { x: BOW_AT.x + BOW_TIPS.top.x, y: by + BOW_TIPS.top.y };
      const botTip = { x: BOW_AT.x + BOW_TIPS.bottom.x, y: by + BOW_TIPS.bottom.y };
      const nockY = by + BOW_GRIP.y;
      const nx = Math.round((topTip.x + botTip.x) / 2 - draw * 12);
      ctx.strokeStyle = draw > 0.7 ? C.white : C.cream;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(topTip.x, topTip.y + 0.5);
      ctx.lineTo(nx + 0.5, nockY + 0.5);
      ctx.lineTo(botTip.x, botTip.y + 0.5);
      ctx.stroke();
      // drawing arm and hand
      const sx = ARCHER_AT.x + ARCHER_SHOULDER.x;
      const sy = ay + ARCHER_SHOULDER.y;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(nx - 1, nockY);
      ctx.stroke();
      ctx.strokeStyle = C.purpleDark;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(nx - 1, nockY);
      ctx.stroke();
      ctx.fillStyle = C.ink;
      ctx.fillRect(nx - 3, nockY - 2, 4, 4);
      ctx.fillStyle = '#f2c9a0';
      ctx.fillRect(nx - 2, nockY - 1, 2, 2);

      if (firingAt === null) {
        ctx.drawImage(arrow.canvas, nx, nockY - 3);
      } else {
        // the loosed arrow streaks to the distant gold
        const k = Math.min(1, (now - firingAt) / 260);
        const x0 = nx + 23;
        const ax = x0 + (TGT.x - x0) * k;
        const ayy = nockY + (TGT.y - nockY) * k - Math.sin(k * Math.PI) * 6;
        ctx.fillStyle = C.goldLight;
        for (let i = 1; i < 6; i++) ctx.fillRect(Math.round(ax - i * 4), Math.round(ayy + (i * (nockY - TGT.y)) / 24), 1, 1);
        ctx.save();
        ctx.translate(Math.round(ax), Math.round(ayy));
        ctx.rotate(Math.atan2(TGT.y - nockY, TGT.x - x0) - Math.cos(k * Math.PI) * 0.15);
        ctx.drawImage(arrow.canvas, -23, -3);
        ctx.restore();
      }

      // speech bubble
      if (hotRef.current && firingAt === null && !reduced) {
        const bx = ARCHER_AT.x - 8;
        const bubY = ay - 13 + Math.round(Math.sin(t * 5));
        ctx.fillStyle = C.ink;
        ctx.fillRect(bx - 1, bubY - 1, 34, 10);
        ctx.fillStyle = C.cream;
        ctx.fillRect(bx, bubY, 32, 8);
        ctx.fillRect(bx + 14, bubY + 8, 3, 2);
        // a tiny pixel arrow + target glyph: "fire!"
        ctx.fillStyle = C.ink;
        ctx.fillRect(bx + 4, bubY + 4, 12, 1);
        ctx.fillRect(bx + 14, bubY + 3, 1, 3);
        ctx.fillRect(bx + 3, bubY + 3, 2, 1);
        ctx.fillRect(bx + 3, bubY + 5, 2, 1);
        ctx.fillStyle = C.red;
        ctx.fillRect(bx + 21, bubY + 1, 6, 6);
        ctx.fillStyle = C.gold;
        ctx.fillRect(bx + 23, bubY + 3, 2, 2);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting) raf = requestAnimationFrame(frame);
    });
    io.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [reduced]);

  const go = () => {
    unlockAudio();
    if (reduced) return onPlay();
    if (firing.current !== null) return;
    firing.current = performance.now();
    sfx.release();
    window.setTimeout(onPlay, 280);
  };

  return (
    <button
      type="button"
      onClick={go}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onPointerDown={() => setHot(true)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      aria-label={label}
      data-testid="archer-hero"
      className="group relative block w-full cursor-pointer touch-manipulation select-none overflow-hidden border-0 bg-transparent p-0 transition-transform duration-150 active:scale-[0.985]"
    >
      <canvas ref={ref} className="pixel block w-full" style={{ aspectRatio: `${W} / ${H}` }} />
      <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap bg-night/80 px-2.5 py-1 font-label text-[10px] uppercase tracking-wider text-gold opacity-80 transition-opacity group-hover:opacity-100">
        Tap the archer to play
      </span>
    </button>
  );
}
