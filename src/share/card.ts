import { C, RESULT_COLORS, type ResultKey } from '@/art/palette';
import { drawEmbeddedArrow } from '@/art/composite';
import { ARCHER_HAND, BOW_GRIP, BOW_POS, SCENE_H, SCENE_W, TARGET, drawArcher, drawBackdrop, drawBow, drawCloud, drawTarget } from '@/art/sprites';
import { noise, raster } from '@/art/pixel';
import { landingFor } from '@/game/landing';
import { arrivalAngle } from '@/game/flight';
import { scoreTier } from '@/lib/tiers';
import { formatDateLong, formatNumber } from '@/lib/format';
import { SITE_URL } from '@/config';
import type { ResultsSummary } from '@core/types.ts';

export const CARD_W = 1080;
export const CARD_H = 1350;
const S = 4; // pixel scale of the art layer

async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load('700 110px "Orbia Digits", "Pixelify Sans"'),
      document.fonts.load('600 52px "Orbia Digits", "Pixelify Sans"'),
      document.fonts.load('400 34px Silkscreen'),
      document.fonts.load('700 150px "Orbia Digits"', '0123456789'),
      document.fonts.load('400 34px "Orbia Digits"', '0123456789'),
    ]);
  } catch {
    /* fall back to whatever is available */
  }
}

/** The range with this day's arrows in the target, at 1× scene resolution. */
export function renderRangeWithShots(summary: Pick<ResultsSummary, 'shots' | 'date' | 'scoringVersion'>) {
  const r = raster(SCENE_W, SCENE_H);
  r.ctx.drawImage(drawBackdrop().canvas, 0, 0);
  r.ctx.drawImage(drawCloud(42, 15, 1).canvas, 18, 10);
  r.ctx.drawImage(drawCloud(30, 11, 4).canvas, 120, 30);
  const t = drawTarget(TARGET.R);
  r.ctx.drawImage(t.canvas, Math.round(TARGET.x - t.w / 2), Math.round(TARGET.y - t.h / 2));
  for (const s of [...summary.shots].sort((a, b) => a.index - b.index)) {
    const L = landingFor(s, summary.date, summary.scoringVersion);
    const x = TARGET.x + L.ux * TARGET.R;
    const y = TARGET.y + L.uy * TARGET.R;
    if (L.hit) {
      r.ctx.fillStyle = C.ink;
      r.ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
    }
    drawEmbeddedArrow(r.ctx, x, y, arrivalAngle(x, y), L.hit ? 1 : 0.55);
  }
  r.ctx.drawImage(drawArcher(0).canvas, BOW_POS.x + BOW_GRIP.x - ARCHER_HAND.x, BOW_POS.y + BOW_GRIP.y - ARCHER_HAND.y);
  r.ctx.drawImage(drawBow().canvas, BOW_POS.x, BOW_POS.y);
  return r;
}

/**
 * Shareable result card (1080×1350). Never contains question text or correct
 * answers — only the score, tier, real percentile, seven outcomes and the target.
 */
export async function renderShareCard(summary: ResultsSummary): Promise<HTMLCanvasElement> {
  await fontsReady();
  const out = document.createElement('canvas');
  out.width = CARD_W;
  out.height = CARD_H;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // night stage with pixel stars
  const grad = ctx.createLinearGradient(0, 0, 0, CARD_H);
  grad.addColorStop(0, '#1b1430');
  grad.addColorStop(1, '#2a2046');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(noise(i, 3) * CARD_W);
    const y = Math.floor(noise(i, 5) * CARD_H);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,229,143,.55)' : 'rgba(171,143,243,.45)';
    ctx.fillRect(x - (x % 4), y - (y % 4), 4, 4);
  }

  const outlined = (text: string, x: number, y: number, font: string, fill: string, sw = 12, shadow?: string) => {
    ctx.font = font;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 2;
    if (shadow) {
      ctx.lineWidth = sw;
      ctx.strokeStyle = shadow;
      ctx.strokeText(text, x, y + sw);
      ctx.fillStyle = shadow;
      ctx.fillText(text, x, y + sw);
    }
    ctx.lineWidth = sw;
    ctx.strokeStyle = '#0f0b1c';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };

  // wordmark
  const logo = drawTarget(9);
  ctx.font = '700 104px "Orbia Digits", "Pixelify Sans"';
  const wordW = ctx.measureText('RBIA').width;
  const logoPx = logo.w * S;
  const lx = Math.round((CARD_W - (logoPx + 12 + wordW)) / 2);
  ctx.drawImage(logo.canvas, lx, 52, logoPx, logo.h * S);
  ctx.textAlign = 'left';
  outlined('RBIA', lx + logoPx + 12, 52 + logo.h * S - 12, '700 104px "Orbia Digits", "Pixelify Sans"', C.cream, 14, C.purple);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(251,245,234,.7)';
  ctx.font = '400 30px Silkscreen';
  ctx.fillText(`DAILY #${summary.challengeNumber} · ${formatDateLong(summary.date).toUpperCase()}`, CARD_W / 2, 222);

  // the range, framed
  const scene = renderRangeWithShots(summary);
  const sx = 60;
  const sy = 256;
  const sw = 960;
  const sh = 640;
  ctx.fillStyle = '#4a3b74';
  ctx.fillRect(sx - 12, sy - 12, sw + 24, sh + 24);
  ctx.fillStyle = '#0f0b1c';
  ctx.fillRect(sx - 6, sy - 6, sw + 12, sh + 12);
  ctx.drawImage(scene.canvas, sx, sy, sw, sh);

  // score
  const tier = scoreTier(summary.totalScore);
  ctx.fillStyle = C.gold;
  ctx.font = '700 44px "Orbia Digits", "Pixelify Sans"';
  ctx.fillText(tier.toUpperCase(), CARD_W / 2, 970);
  ctx.font = '700 150px "Orbia Digits", "Pixelify Sans"';
  const scoreText = formatNumber(summary.totalScore);
  const scoreW = ctx.measureText(scoreText).width;
  ctx.font = '400 56px "Orbia Digits", "Pixelify Sans"';
  const maxText = ` / ${formatNumber(summary.maxScore)}`;
  const maxW = ctx.measureText(maxText).width;
  const x0 = CARD_W / 2 - (scoreW + maxW) / 2;
  ctx.textAlign = 'left';
  outlined(scoreText, x0, 1118, '700 150px "Orbia Digits", "Pixelify Sans"', C.cream, 14, '#0f0b1c');
  ctx.fillStyle = 'rgba(251,245,234,.55)';
  ctx.font = '400 56px "Orbia Digits", "Pixelify Sans"';
  ctx.fillText(maxText, x0 + scoreW + 8, 1118);
  ctx.textAlign = 'center';

  // seven outcome pips
  const pip = 58;
  const gap = 14;
  const total = 7 * pip + 6 * gap;
  let px0 = CARD_W / 2 - total / 2;
  const pipY = 1160;
  for (let i = 0; i < 7; i++) {
    const s = summary.shots.find((x) => x.index === i);
    const col = s ? RESULT_COLORS[s.result as ResultKey] : { base: '#3a2d5e', light: '#4a3b74', dark: '#2a2046' };
    ctx.fillStyle = '#0f0b1c';
    ctx.fillRect(px0, pipY, pip, pip);
    ctx.fillStyle = col.base;
    ctx.fillRect(px0 + 6, pipY + 6, pip - 12, pip - 12);
    ctx.fillStyle = col.light;
    ctx.fillRect(px0 + 6, pipY + 6, pip - 12, 6);
    ctx.fillRect(px0 + 6, pipY + 6, 6, pip - 12);
    px0 += pip + gap;
  }

  // footer line: real percentile when available, tagline, address
  const pctl = summary.comparison.percentile;
  ctx.fillStyle = C.cream;
  ctx.font = '600 44px "Orbia Digits", "Pixelify Sans"';
  ctx.fillText(pctl !== null ? `Better than ${pctl}% of players` : 'How close can you get?', CARD_W / 2, 1272);
  ctx.fillStyle = C.goldLight;
  ctx.font = '400 28px Silkscreen';
  ctx.fillText(pctl !== null ? (SITE_URL ? `HOW CLOSE CAN YOU GET? · ${SITE_URL.toUpperCase()}` : 'HOW CLOSE CAN YOU GET?') : SITE_URL ? SITE_URL.toUpperCase() : 'PLAY TODAY’S ORBIA', CARD_W / 2, 1320);
  return out;
}

const EMOJI: Record<ResultKey, string> = {
  bullseye: '🟨',
  extremely_close: '🟪',
  close: '🟥',
  far_away: '🟩',
  completely_wrong: '⬜',
};

export function shareText(summary: ResultsSummary): string {
  const squares = [...summary.shots].sort((a, b) => a.index - b.index).map((s) => EMOJI[s.result as ResultKey]).join('');
  const lines = [`ORBIA #${summary.challengeNumber} · ${formatNumber(summary.totalScore)}/${formatNumber(summary.maxScore)}`, squares];
  if (summary.comparison.percentile !== null) lines.push(`Better than ${summary.comparison.percentile}% of players`);
  lines.push(SITE_URL ? `How close can you get? ${SITE_URL}` : 'How close can you get?');
  return lines.join('\n');
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Native share with the PNG when supported; otherwise text share; otherwise copy. */
export async function shareResult(summary: ResultsSummary, canvas: HTMLCanvasElement): Promise<'shared' | 'copied' | 'cancelled'> {
  const text = shareText(summary);
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  try {
    const blob = await canvasToBlob(canvas);
    const file = new File([blob], `orbia-${summary.date}.png`, { type: 'image/png' });
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], text, title: 'ORBIA' });
      return 'shared';
    }
    if (nav.share) {
      await nav.share({ text, title: 'ORBIA', url: SITE_URL ? `https://${SITE_URL}` : window.location.origin });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'cancelled';
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
