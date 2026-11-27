import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApiData } from '@/auth/SessionProvider';
import { ApiError } from '@/api/types';
import { RangeBoard } from '@/components/Art';
import { CountUp, Countdown, ErrorBox, ProgressPips, ResultChip, Spinner } from '@/components/Bits';
import { Footer, Header } from '@/components/Layout';
import { PixelIcon } from '@/components/PixelIcon';
import { C, RESULT_COLORS, RESULT_NAMES, RESULT_ORDER, type ResultKey } from '@/art/palette';
import { canvasToBlob, downloadBlob, renderShareCard, shareResult, shareText } from '@/share/card';
import { formatAnswer, formatDateLong, formatNumber } from '@/lib/format';
import { useReducedMotion } from '@/lib/prefs';
import { scoreTier } from '@/lib/tiers';
import { sfx } from '@/audio/sfx';
import { nextResetAt } from '@core/dates.ts';
import { MIN_OTHER_PLAYERS } from '@core/ranking.ts';
import type { ResultsSummary } from '@core/types.ts';

/** One-time pixel confetti when a finished day is first opened. */
function Confetti({ run }: { run: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!run || !canvas) return;
    const W = 160;
    const H = 120;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    const colors = [C.gold, C.goldLight, C.purple, C.red, C.green, C.coral, C.white];
    const bits = Array.from({ length: 90 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * 30,
      y: H * 0.35,
      vx: (Math.random() - 0.5) * 2.6,
      vy: -1.5 - Math.random() * 2.2,
      c: colors[Math.floor(Math.random() * colors.length)],
      s: Math.random() < 0.3 ? 2 : 1,
    }));
    let raf = 0;
    let frame = 0;
    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, W, H);
      for (const b of bits) {
        b.vy += 0.06;
        b.vx *= 0.99;
        b.x += b.vx;
        b.y += b.vy;
        ctx.fillStyle = b.c;
        ctx.globalAlpha = Math.max(0, 1 - frame / 170);
        ctx.fillRect(Math.round(b.x), Math.round(b.y), b.s, b.s);
      }
      if (frame < 170) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run]);
  if (!run) return null;
  return <canvas ref={ref} className="pixel pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden="true" />;
}

function useShareCard(summary: ResultsSummary) {
  const [card, setCard] = useState<HTMLCanvasElement | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void renderShareCard(summary).then((c) => {
      if (!alive) return;
      setCard(c);
      setPreview(c.toDataURL('image/png'));
    });
    return () => {
      alive = false;
    };
  }, [summary]);
  return { card, preview };
}

export default function Results() {
  const { date } = useParams();
  const { data, error, loading } = useApiData((api) => api.getResults(date), [date]);
  const { data: profile } = useApiData((api) => api.getProfile());
  const resetAt = useMemo(() => nextResetAt(new Date()).toISOString(), []);

  if (loading && !data) {
    return (
      <div className="stage min-h-dvh">
        <Header dark />
        <Spinner label="Tallying your arrows" />
      </div>
    );
  }
  if (error || !data) {
    const notDone = error instanceof ApiError && error.code === 'not_complete';
    return (
      <>
        <Header />
        <main className="mx-auto w-full max-w-xl px-4 pt-6">
          <ErrorBox
            title={notDone ? 'Not finished yet' : 'Couldn’t load results'}
            message={error?.message ?? 'Unknown error'}
            action={
              <Link to={notDone ? '/play' : '/'} className="btn btn-gold h-12 px-6">
                {notDone ? 'Continue playing' : 'Home'}
              </Link>
            }
          />
        </main>
      </>
    );
  }
  return <ResultsView data={data} isToday={!date} resetAt={resetAt} streak={profile?.stats.effectiveStreak ?? 0} />;
}

function ResultsView({ data, isToday, resetAt, streak }: { data: ResultsSummary; isToday: boolean; resetAt: string; streak: number }) {
  const reduced = useReducedMotion();
  const { card, preview } = useShareCard(data);
  const [toast, setToast] = useState<string | null>(null);
  const cmp = data.comparison;
  const results = data.shots.map((s) => s.result) as ResultKey[];

  // celebrate once per finished day
  const [celebrate] = useState(() => {
    if (reduced) return false;
    try {
      const k = `orbia.celebrated.${data.date}`;
      if (sessionStorage.getItem(k)) return false;
      sessionStorage.setItem(k, '1');
    } catch {
      /* storage unavailable: celebrate anyway */
    }
    return true;
  });
  useEffect(() => {
    if (celebrate) sfx.complete();
  }, [celebrate]);

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2400);
  };
  const share = async () => {
    if (!card) return;
    try {
      const r = await shareResult(data, card);
      if (r === 'copied') flash('Result copied — paste it anywhere');
    } catch {
      flash('Sharing isn’t available here — use Copy text');
    }
  };

  return (
    <>
      <section className="stage overflow-hidden pb-10" aria-labelledby="score-title">
        <Confetti run={celebrate} />
        <Header dark />
        <div className="mx-auto grid w-full max-w-5xl gap-5 px-4 pt-2 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:gap-x-10 lg:pt-6">
          <div className="text-center lg:col-start-1 lg:row-start-1 lg:self-end lg:text-left">
            <div className="label text-cream/60">
              Daily #{data.challengeNumber} · {formatDateLong(data.date)}
            </div>
            <h1 id="score-title" className="h-display mt-2 text-[1.75rem] text-gold sm:text-4xl" style={{ textShadow: '0 3px 0 #0f0b1c' }}>
              {scoreTier(data.totalScore)}
            </h1>
            <div className="mt-2 flex items-baseline justify-center gap-2 lg:justify-start">
              <span className="h-display whitespace-nowrap text-[3.6rem] leading-none text-cream sm:text-[5.5rem]" style={{ textShadow: '0 5px 0 #0f0b1c' }}>
                <CountUp value={data.totalScore} duration={1700} tick />
              </span>
              <span className="h-display text-lg text-cream/50 sm:text-xl">/ {formatNumber(data.maxScore)}</span>
            </div>
            <div className="mt-3">
              {cmp.percentile !== null ? (
                <div className="inline-block border-[3px] border-[#0f0b1c] bg-orchid px-4 py-2 font-display text-base font-bold uppercase tracking-wide text-cream animate-pop sm:text-lg" style={{ boxShadow: '0 5px 0 #0f0b1c, inset 0 3px 0 #ab8ff3' }}>
                  Better than {cmp.percentile}% of players
                </div>
              ) : (
                <p className="mx-auto max-w-xs text-sm text-cream/70 lg:mx-0">Not enough players yet — your percentile appears once {MIN_OTHER_PLAYERS + 1} archers have finished.</p>
              )}
              {cmp.rank !== null && (
                <p className="mt-1.5 text-sm text-cream/60">
                  Rank <strong className="font-display text-cream">#{cmp.rank}</strong> of {formatNumber(cmp.totalPlayers)} {cmp.totalPlayers === 1 ? 'player' : 'players'} {isToday ? 'so far today' : 'that day'}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
            <div className="viewport -mx-4 border-x-0 sm:mx-0 sm:border-x-[3px]">
              <RangeBoard shots={data.shots} date={data.date} version={data.scoringVersion} className="block w-full" label={`The target with ${data.shots.length - data.counts.completely_wrong} of 7 arrows on the board`} />
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-night/85 p-1.5">
                <ProgressPips results={results} dark />
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:col-start-1 lg:row-start-2 lg:self-start">
            <ShareButtons onShare={share} card={card} data={data} flash={flash} />
            <ul className="flex flex-wrap justify-center gap-1.5 lg:justify-start" aria-label="Breakdown">
              {RESULT_ORDER.map((k) => (
                <li key={k} className="flex items-center gap-1.5 bg-white/5 px-2 py-1.5" title={RESULT_NAMES[k]}>
                  <span className="h-3 w-3 border-2 border-[#0f0b1c]" style={{ background: RESULT_COLORS[k].base }} />
                  <span className="text-xs text-cream/70">{RESULT_NAMES[k]}</span>
                  <span className="font-display text-sm font-bold text-cream">{data.counts[k]}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mx-auto mt-5 max-w-5xl px-4 text-center sm:px-6" aria-live="polite">
          <span className="text-sm font-bold text-gold-light">{toast}</span>
        </div>
      </section>

      <main className="mx-auto grid w-full max-w-5xl gap-10 px-4 pt-8 sm:px-6 md:grid-cols-[1fr_260px]">
        <div className="grid content-start gap-6">
          <div className="flex flex-wrap items-center gap-3">
            {streak > 0 && (
              <span className="chip bg-coral text-cream">
                <PixelIcon name="flame" size={12} /> {streak}-day streak
              </span>
            )}
            {isToday && (
              <span className="text-ink-soft">
                Next ORBIA in <Countdown to={resetAt} className="font-display font-bold text-ink" />
              </span>
            )}
          </div>
          <details className="group" open>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <h2 className="h-display text-2xl">The answers</h2>
              <span className="label text-ink-mute group-open:hidden">Show</span>
              <span className="label hidden text-ink-mute group-open:inline">Hide</span>
            </summary>
            <ol className="mt-3 divide-y-2 divide-dashed divide-ink/10">
              {data.shots.map((s) => (
                <li key={s.index} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[15px] font-medium">
                      <span className="text-ink-mute">{s.index + 1}.</span> {s.text}
                    </span>
                    <ResultChip result={s.result} className="shrink-0" />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
                    <span>
                      Answer <strong className="font-display text-ink">{formatAnswer(s.correctAnswer, s.unit, s.decimals)}</strong>
                    </span>
                    <span>
                      You <strong className="font-display text-ink">{formatAnswer(s.playerAnswer, s.unit, s.decimals)}</strong>
                    </span>
                    <span className="font-display">+{formatNumber(s.points)}</span>
                  </div>
                </li>
              ))}
            </ol>
          </details>
          <div className="flex flex-wrap gap-3">
            <Link to="/leaderboard" className="btn btn-purple h-12 px-6">
              <PixelIcon name="trophy" /> Leaderboard
            </Link>
            <Link to="/" className="btn btn-cream h-12 px-6">
              Home
            </Link>
          </div>
        </div>
        <aside aria-label="Your share card">
          <div className="label mb-2 text-ink-mute">Your share card</div>
          <div className="border-[3px] border-ink bg-night" style={{ aspectRatio: '1080 / 1350', boxShadow: '0 5px 0 #271f35' }}>
            {preview ? <img src={preview} alt="Your ORBIA result card" className="pixel h-full w-full" /> : <Spinner label="Drawing card" />}
          </div>
          <p className="mt-2 text-xs text-ink-mute">Shows your score and shots — never the answers. Long-press to save on a phone.</p>
        </aside>
      </main>
      <Footer />
    </>
  );
}

function ShareButtons({ onShare, card, data, flash }: { onShare: () => void; card: HTMLCanvasElement | null; data: ResultsSummary; flash: (m: string) => void }) {
  return (
    <div className="grid gap-2.5">
      <button className="btn-hero w-full" disabled={!card} onClick={onShare} data-testid="share">
        <PixelIcon name="share" size={22} /> Share results
      </button>
      <div className="grid grid-cols-2 gap-2.5">
        <button
          className="btn btn-cream h-11 text-sm"
          disabled={!card}
          onClick={async () => card && downloadBlob(await canvasToBlob(card), `orbia-${data.date}.png`)}
        >
          <PixelIcon name="download" size={16} /> Image
        </button>
        <button
          className="btn btn-cream h-11 text-sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(shareText(data));
              flash('Copied!');
            } catch {
              flash('Couldn’t reach the clipboard');
            }
          }}
        >
          <PixelIcon name="copy" size={16} /> Copy text
        </button>
      </div>
    </div>
  );
}
