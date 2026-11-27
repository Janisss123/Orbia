import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApiData } from '@/auth/SessionProvider';
import { ApiError } from '@/api/types';
import { TargetBoard } from '@/components/Art';
import { CountUp, Countdown, ErrorBox, ProgressPips, ResultChip, SectionTitle, Spinner } from '@/components/Bits';
import { Footer, Header } from '@/components/Layout';
import { PixelIcon } from '@/components/PixelIcon';
import { RESULT_COLORS, RESULT_NAMES, RESULT_ORDER, type ResultKey } from '@/art/palette';
import { canvasToBlob, downloadBlob, renderShareCard, shareResult, shareText } from '@/share/card';
import { formatAnswer, formatDateLong, formatNumber } from '@/lib/format';
import { nextResetAt } from '@core/dates.ts';
import { MIN_OTHER_PLAYERS } from '@core/ranking.ts';
import type { ResultsSummary } from '@core/types.ts';

function ShareSection({ summary }: { summary: ResultsSummary }) {
  const [card, setCard] = useState<HTMLCanvasElement | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2200);
  };

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="share-title">
      <SectionTitle kicker="Challenge your friends">
        <span id="share-title">Share your card</span>
      </SectionTitle>
      <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,240px)_1fr]">
        <div className="mx-auto w-full max-w-[240px] border-[3px] border-ink bg-paper" style={{ aspectRatio: '1080 / 1350' }}>
          {preview ? <img src={preview} alt="Your ORBIA result card" className="pixel h-full w-full" /> : <Spinner label="Drawing card" />}
        </div>
        <div className="space-y-3">
          <p className="text-ink-soft">Your card shows your score and seven colour-coded shots — never the answers — so friends can play the same challenge.</p>
          <pre className="whitespace-pre-wrap border-2 border-dashed border-ink/40 bg-white/60 p-3 font-display text-sm">{shareText(summary)}</pre>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-gold h-12 px-5"
              disabled={!card}
              onClick={async () => {
                if (!card) return;
                try {
                  const r = await shareResult(summary, card);
                  if (r === 'copied') flash('Result copied to clipboard');
                } catch {
                  flash('Sharing is not available here — try Download');
                }
              }}
            >
              <PixelIcon name="share" /> Share
            </button>
            <button
              className="btn btn-cream h-12 px-5"
              disabled={!card}
              onClick={async () => card && downloadBlob(await canvasToBlob(card), `orbia-${summary.date}.png`)}
            >
              <PixelIcon name="download" /> Download PNG
            </button>
            <button
              className="btn btn-cream h-12 px-5"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareText(summary));
                  flash('Copied!');
                } catch {
                  flash('Could not access the clipboard');
                }
              }}
            >
              <PixelIcon name="copy" /> Copy text
            </button>
          </div>
          <div className="h-6 text-sm font-semibold text-orchid-dark" aria-live="polite">
            {toast}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Results() {
  const { date } = useParams();
  const { data, error, loading } = useApiData((api) => api.getResults(date), [date]);
  const { data: profile } = useApiData((api) => api.getProfile());
  const resetAt = useMemo(() => nextResetAt(new Date()).toISOString(), []);

  if (loading && !data) {
    return (
      <>
        <Header />
        <Spinner label="Tallying your arrows" />
      </>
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

  const { comparison: cmp } = data;
  const results = data.shots.map((s) => s.result) as ResultKey[];
  const isToday = !date;

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 pt-4 sm:px-6">
        <section className="panel overflow-hidden p-0" aria-labelledby="score-title">
          <div className="grid md:grid-cols-[1.05fr_1fr]">
            <div className="p-5 sm:p-8">
              <div className="label text-orchid-dark">
                ORBIA · Daily #{data.challengeNumber} · {formatDateLong(data.date)}
              </div>
              <h1 id="score-title" className="sr-only">
                Your result
              </h1>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span
                  className="whitespace-nowrap font-display text-5xl font-bold leading-none text-gold sm:text-6xl"
                  style={{ textShadow: '3px 0 #271f35,-3px 0 #271f35,0 3px #271f35,0 -3px #271f35,3px 3px #271f35,-3px 3px #271f35,3px -3px #271f35,-3px -3px #271f35,6px 6px 0 #271f35' }}
                >
                  <CountUp value={data.totalScore} duration={1600} tick />
                </span>
                <span className="whitespace-nowrap font-display text-xl font-semibold text-ink-soft">/ {formatNumber(data.maxScore)}</span>
              </div>

              <div className="mt-5">
                {cmp.percentile !== null ? (
                  <div className="inline-block border-[3px] border-ink bg-orchid px-4 py-2 font-label text-sm uppercase tracking-wider text-cream" style={{ boxShadow: '4px 4px 0 #271f35' }}>
                    Better than {cmp.percentile}% of players
                  </div>
                ) : (
                  <div className="inline-block border-[3px] border-dashed border-ink/50 px-4 py-2 text-ink-soft">
                    Not enough players yet — percentiles appear once {MIN_OTHER_PLAYERS + 1} archers have finished.
                  </div>
                )}
                {cmp.rank !== null && (
                  <p className="mt-3 text-ink-soft">
                    Rank <strong className="text-ink">#{cmp.rank}</strong> of {formatNumber(cmp.totalPlayers)} {cmp.totalPlayers === 1 ? 'player' : 'players'}{' '}
                    {isToday ? 'so far today' : 'that day'}
                    {cmp.totalPlayers > 1 && <> · outscored {formatNumber(cmp.outperformed)}</>}
                  </p>
                )}
              </div>

              <div className="mt-5">
                <ProgressPips results={results} size="lg" />
              </div>

              <ul className="mt-5 space-y-1.5" aria-label="Breakdown">
                {RESULT_ORDER.map((k) => (
                  <li key={k} className="flex items-center gap-3">
                    <span className="h-5 w-5 shrink-0 border-2 border-ink" style={{ background: RESULT_COLORS[k].base, boxShadow: `inset 2px 2px 0 ${RESULT_COLORS[k].light}` }} />
                    <span className="flex-1">{RESULT_NAMES[k]}</span>
                    <span className="font-display text-lg font-bold tabular-nums">× {data.counts[k]}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {profile && profile.stats.effectiveStreak > 0 && (
                  <span className="chip bg-coral text-cream">
                    <PixelIcon name="flame" size={12} /> {profile.stats.effectiveStreak}-day streak
                  </span>
                )}
                {isToday && (
                  <span className="text-ink-soft">
                    Next ORBIA in <Countdown to={resetAt} className="font-semibold text-ink" />
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center justify-center border-t-[3px] border-ink bg-sky/40 p-6 md:border-l-[3px] md:border-t-0">
              <TargetBoard
                shots={data.shots}
                date={data.date}
                version={data.scoringVersion}
                className="w-full max-w-[420px]"
                label={`Target with ${data.shots.length - data.counts.completely_wrong} arrows on the board`}
              />
            </div>
          </div>
        </section>

        <ShareSection summary={data} />

        <section className="panel p-5 sm:p-6" aria-labelledby="recap-title">
          <SectionTitle kicker="Answers">
            <span id="recap-title">Today’s seven shots</span>
          </SectionTitle>
          <ol className="space-y-3">
            {data.shots.map((s) => (
              <li key={s.index} className="border-2 border-ink bg-white/60 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="font-medium">
                    {s.index + 1}. {s.text}
                  </span>
                  <ResultChip result={s.result} />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
                  <span>
                    You: <strong className="text-ink">{formatAnswer(s.playerAnswer, s.unit, s.decimals)}</strong>
                  </span>
                  <span>
                    Answer: <strong className="text-ink">{formatAnswer(s.correctAnswer, s.unit, s.decimals)}</strong>
                  </span>
                  <span>+{formatNumber(s.points)}</span>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/leaderboard" className="btn btn-purple h-12 px-6">
              <PixelIcon name="trophy" /> Leaderboard
            </Link>
            <Link to="/" className="btn btn-cream h-12 px-6">
              Home
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
