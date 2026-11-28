// ORBIA sound design — synthesised with WebAudio (no audio files to download).
import type { ResultCategory } from '@core/types.ts';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readMuted();
let noiseBuf: AudioBuffer | null = null;

function readMuted(): boolean {
  try {
    return localStorage.getItem('orbia.muted') === '1';
  } catch {
    return false;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('orbia.muted', m ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
  if (master) master.gain.value = m ? 0 : 0.55;
}

/** Must be called from a user gesture at least once (browser autoplay policy). */
export function unlockAudio() {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function ready(): AudioContext | null {
  if (!ctx || !master || muted) return null;
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number, endFreq?: number) {
  const c = ready();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master!);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function noise(start: number, dur: number, vol: number, filter: BiquadFilterType, f0: number, f1: number, q = 1) {
  const c = ready();
  if (!c || !noiseBuf) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const bq = c.createBiquadFilter();
  bq.type = filter;
  bq.Q.value = q;
  bq.frequency.setValueAtTime(f0, start);
  bq.frequency.exponentialRampToValueAtTime(f1, start + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + Math.min(0.05, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(bq).connect(g).connect(master!);
  src.start(start, Math.random() * 0.5);
  src.stop(start + dur + 0.05);
}

const now = () => (ctx ? ctx.currentTime : 0);

export const sfx = {
  click() {
    tone(660, now(), 0.06, 'square', 0.05, 520);
  },
  tick() {
    tone(1200, now(), 0.03, 'square', 0.025);
  },
  /** Bow creak while the string is drawn. */
  draw(ms: number) {
    const t = now();
    const d = ms / 1000;
    noise(t, d, 0.05, 'bandpass', 300, 900, 6);
    tone(90, t, d, 'sawtooth', 0.012, 140);
  },
  /** Camera push-in: a low rising swell. */
  zoomIn() {
    const t = now();
    noise(t, 0.45, 0.06, 'bandpass', 180, 900, 2);
    tone(70, t, 0.45, 'sine', 0.08, 140);
  },
  /** String release: a sharp thwip, a plucked twang and a click. */
  release() {
    const t = now();
    noise(t, 0.06, 0.18, 'highpass', 4000, 1500);
    tone(220, t, 0.3, 'triangle', 0.24, 98);
    tone(440, t, 0.1, 'square', 0.05, 180);
    tone(1200, t, 0.04, 'square', 0.03, 600);
  },
  whoosh(ms: number) {
    const t = now();
    noise(t, ms / 1000, 0.09, 'bandpass', 500, 2400, 1.5);
  },
  /** Wind rushing past the arrow; good shots shimmer as they fly. */
  flight(ms: number, result: ResultCategory) {
    const t = now();
    const d = ms / 1000;
    noise(t, d, 0.07, 'bandpass', 350, 1600, 1.2);
    noise(t + d * 0.7, d * 0.3, 0.05, 'highpass', 1500, 4000);
    const shimmer: Partial<Record<ResultCategory, { notes: number[]; vol: number }>> = {
      bullseye: { notes: [1568, 1760, 2093, 2349, 2637], vol: 0.035 },
      extremely_close: { notes: [1319, 1568, 1760], vol: 0.025 },
      close: { notes: [1047, 1319], vol: 0.015 },
    };
    const sh = shimmer[result];
    if (!sh) return;
    const count = Math.floor(d * 6);
    for (let i = 0; i < count; i++) tone(sh.notes[i % sh.notes.length], t + 0.2 + i * (d / count) * 0.9, 0.18, 'triangle', sh.vol);
  },
  impact(result: ResultCategory) {
    const t = now();
    if (result === 'completely_wrong') {
      // a soft thud in the dirt, then a comedic slide-whistle "wahh"
      noise(t, 0.2, 0.12, 'lowpass', 600, 120);
      tone(120, t, 0.22, 'triangle', 0.1, 60);
      tone(880, t + 0.12, 0.55, 'sine', 0.07, 180);
      tone(440, t + 0.12, 0.55, 'triangle', 0.035, 110);
      return;
    }
    // the thunk into straw
    tone(130, t, 0.16, 'sine', 0.32, 55);
    noise(t, 0.08, 0.2, 'lowpass', 1800, 300);
    const chime: Record<Exclude<ResultCategory, 'completely_wrong' | 'bullseye'>, number[]> = {
      extremely_close: [659.25, 987.77],
      close: [523.25, 783.99],
      far_away: [440],
    };
    if (result === 'bullseye') {
      tone(60, t, 0.5, 'sine', 0.35, 35); // deep boom under the fanfare
      noise(t, 0.4, 0.12, 'lowpass', 2500, 200);
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => tone(f, t + 0.06 + i * 0.07, 0.35, 'square', 0.05));
      notes.forEach((f, i) => tone(f * 2, t + 0.06 + i * 0.07, 0.25, 'triangle', 0.035));
      tone(1046.5, t + 0.45, 0.9, 'triangle', 0.08);
      noise(t + 0.05, 0.9, 0.035, 'highpass', 6000, 9000);
      return;
    }
    chime[result].forEach((f, i) => tone(f, t + 0.05 + i * 0.08, 0.28, 'triangle', 0.09));
  },
  complete() {
    const t = now();
    [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(f, t + i * 0.1, 0.4, 'triangle', 0.08));
  },
};
