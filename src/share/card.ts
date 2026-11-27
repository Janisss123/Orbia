import { C, RESULT_COLORS, type ResultKey } from '@/art/palette';
import { renderTargetBoard } from '@/art/composite';
import { drawTarget } from '@/art/sprites';
import { bayer, raster, rect } from '@/art/pixel';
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

/**
 * Shareable result card. Never contains question text or correct answers —
 * only the score, the seven coloured outcomes and the target.
 */
export async function renderShareCard(summary: ResultsSummary): Promise<HTMLCanvasElement> {
  await fontsReady();
  const lw = CARD_W / S;
  const lh = Math.ceil(CARD_H / S);
  const art = raster(lw, lh);
  // paper background with a faint checker texture
  rect(art, 0, 0, lw, lh, C.cream);
  art.ctx.fillStyle = C.paper;
  for (let y = 0; y < lh; y += 1) for (let x = (y % 4) * 2; x < lw; x += 8) if (bayer(x, y) < 0.5) art.ctx.fillRect(x, y, 1, 1);
  // notched ink frame + gold inner line
  const n = 3;
  rect(art, n, 0, lw - 2 * n, 3, C.ink);
  rect(art, n, lh - 3, lw - 2 * n, 3, C.ink);
  rect(art, 0, n, 3, lh - 2 * n, C.ink);
  rect(art, lw - 3, n, 3, lh - 2 * n, C.ink);
  rect(art, 2, 2, 3, 3, C.ink);
  rect(art, lw - 5, 2, 3, 3, C.ink);
  rect(art, 2, lh - 5, 3, 3, C.ink);
  rect(art, lw - 5, lh - 5, 3, 3, C.ink);
  for (let x = 8; x < lw - 8; x += 2) {
    art.ctx.fillStyle = C.gold;
    art.ctx.fillRect(x, 7, 1, 1);
    art.ctx.fillRect(x, lh - 8, 1, 1);
  }
  // logo target
  const logo = drawTarget(9);
  const logoX = 58;
  art.ctx.drawImage(logo.canvas, logoX, 16);
  // the day's board
  const board = renderTargetBoard(summary.shots, summary.date, summary.scoringVersion, 38);
  const boardY = 146;
  art.ctx.drawImage(board.canvas, Math.round((lw - board.w) / 2), boardY);
  // seven pips
  const pip = 15;
  const gap = 4;
  const total = 7 * pip + 6 * gap;
  const px0 = Math.round((lw - total) / 2);
  const pipY = boardY + board.h + 6;
  for (let i = 0; i < 7; i++) {
    const s = summary.shots.find((x) => x.index === i);
    const x = px0 + i * (pip + gap);
    rect(art, x, pipY, pip, pip, C.ink);
    const col = s ? RESULT_COLORS[s.result as ResultKey] : { base: C.sand, light: C.cream, dark: C.sandDark };
    rect(art, x + 2, pipY + 2, pip - 4, pip - 4, col.base);
    rect(art, x + 2, pipY + 2, pip - 4, 2, col.light);
    rect(art, x + 2, pipY + 2, 2, pip - 4, col.light);
  }

  const out = document.createElement('canvas');
  out.width = CARD_W;
  out.height = CARD_H;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(art.canvas, 0, 0, lw * S, lh * S);

  const outlined = (text: string, x: number, y: number, font: string, fill: string, stroke = C.ink, sw = 12, shadow?: string) => {
    ctx.font = font;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 2;
    if (shadow) {
      ctx.lineWidth = sw;
      ctx.strokeStyle = shadow;
      ctx.strokeText(text, x + sw * 0.7, y + sw * 0.7);
      ctx.fillStyle = shadow;
      ctx.fillText(text, x + sw * 0.7, y + sw * 0.7);
    }
    ctx.lineWidth = sw;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };

  ctx.textBaseline = 'alphabetic';
  // wordmark
  ctx.textAlign = 'left';
  outlined('RBIA', logoX * S + logo.w * S + 10, 16 * S + logo.h * S - 14, '700 120px "Orbia Digits", "Pixelify Sans"', C.cream, C.ink, 14, C.purple);
  ctx.textAlign = 'center';
  ctx.fillStyle = C.inkSoft;
  ctx.font = '400 34px Silkscreen';
  ctx.fillText(`DAILY #${summary.challengeNumber} · ${formatDateLong(summary.date).toUpperCase()}`, CARD_W / 2, 262);

  // score
  ctx.font = '700 150px "Orbia Digits", "Pixelify Sans"';
  const scoreText = formatNumber(summary.totalScore);
  const scoreW = ctx.measureText(scoreText).width;
  ctx.font = '600 64px "Orbia Digits", "Pixelify Sans"';
  const maxText = ` / ${formatNumber(summary.maxScore)}`;
  const maxW = ctx.measureText(maxText).width;
  const sx = CARD_W / 2 - (scoreW + maxW) / 2;
  ctx.textAlign = 'left';
  outlined(scoreText, sx, 420, '700 150px "Orbia Digits", "Pixelify Sans"', C.gold, C.ink, 14, C.ink);
  ctx.fillStyle = C.inkSoft;
  ctx.font = '600 64px "Orbia Digits", "Pixelify Sans"';
  ctx.fillText(maxText, sx + scoreW + 8, 420);

  // percentile ribbon (only with real comparison data)
  ctx.textAlign = 'center';
  const pctl = summary.comparison.percentile;
  if (pctl !== null) {
    const label = `BETTER THAN ${pctl}% OF PLAYERS`;
    ctx.font = '400 38px Silkscreen';
    const w = ctx.measureText(label).width + 64;
    const x = CARD_W / 2 - w / 2;
    ctx.fillStyle = C.ink;
    ctx.fillRect(x + 8, 470 + 8, w, 72);
    ctx.fillStyle = C.purple;
    ctx.fillRect(x, 470, w, 72);
    ctx.fillStyle = C.purpleLight;
    ctx.fillRect(x, 470, w, 6);
    ctx.fillStyle = C.cream;
    ctx.fillText(label, CARD_W / 2, 520);
  }

  // footer
  ctx.fillStyle = C.ink;
  ctx.font = '600 54px "Orbia Digits", "Pixelify Sans"';
  ctx.fillText('How close can you get?', CARD_W / 2, CARD_H - 112);
  if (SITE_URL) {
    ctx.fillStyle = C.purpleDark;
    ctx.font = '400 32px Silkscreen';
    ctx.fillText(SITE_URL.toUpperCase(), CARD_W / 2, CARD_H - 58);
  }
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
