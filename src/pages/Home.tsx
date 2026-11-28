import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArcherHero } from '@/components/ArcherHero';
import { Countdown, ProgressPips, Spinner } from '@/components/Bits';
import { Footer, Header, ScoringLegend } from '@/components/Layout';
import { LeaderboardList } from '@/components/LeaderboardList';
import { PixelIcon } from '@/components/PixelIcon';
import { TargetIcon, Wordmark } from '@/components/Art';
import { useApiData } from '@/auth/SessionProvider';
import { formatNumber } from '@/lib/format';
import { unlockAudio } from '@/audio/sfx';
import type { DailyState } from '@core/types.ts';
import type { ResultKey } from '@/art/palette';

/** The single primary action, which adapts to today's progress. */
function PlayCta({ state, loading }: { state: DailyState | null; loading: boolean }) {
  if (loading && !state) {
    return (
      <button className="btn-hero w-full" disabled>
        Loading…
      </button>
    );
  }
  if (state?.complete) {
    return (
      <Link to="/results" className="btn btn-purple h-[4.25rem] w-full text-2xl" data-testid="view-results">
        <PixelIcon name="trophy" size={22} /> Your results · {formatNumber(state.totalScore)}
      </Link>
    );
  }
  const started = (state?.shots.length ?? 0) > 0;
  return (
    <Link to="/play" onClick={unlockAudio} className="btn-hero w-full" style={{ animation: 'shimmer 3.5s linear infinite, glow 2.4s ease-in-out infinite' }} data-testid="play-daily">
      <PixelIcon name="arrow" size={26} />
      {started ? `Continue · ${state!.shots.length}/7` : 'Play daily'}
    </Link>
  );
}

function TitleScreen() {
  const navigate = useNavigate();
  const { data: state, loading, error, reload } = useApiData((api) => api.getState());
  // a new ORBIA starts at 00:00 UTC — refresh without needing a page reload
  useEffect(() => {
    if (!state) return;
    const ms = Date.parse(state.resetsAt) - Date.now() + 1500;
    if (ms > 2 ** 31 - 1) return;
    const t = setTimeout(reload, Math.max(1000, ms));
    return () => clearTimeout(t);
  }, [state, reload]);
  const results = (state?.shots.map((s) => s.result) ?? []) as ResultKey[];
  const destination = state?.complete ? '/results' : '/play';

  return (
    <section className="stage" aria-labelledby="tagline">
      <Header dark />
      <div className="mx-auto grid w-full max-w-5xl items-center gap-x-10 gap-y-4 px-4 pb-8 pt-1 sm:px-6 md:grid-cols-[1.15fr_1fr] md:pb-14 md:pt-6">
        <div className="-mx-4 sm:mx-0 md:order-1">
          <div className="viewport border-x-0 sm:border-x-[3px]">
            <ArcherHero onPlay={() => navigate(destination)} label={state?.complete ? 'See today’s results' : 'Play today’s ORBIA'} />
          </div>
        </div>
        <div className="text-center md:order-2 md:text-left">
          <div className="hidden md:block">
            <Wordmark size="lg" />
          </div>
          <h1 id="tagline" className="h-display text-[2.1rem] text-cream sm:text-5xl md:mt-5" style={{ textShadow: '0 4px 0 #0f0b1c' }}>
            How close can you get?
          </h1>
          <div className="mt-4">
            <PlayCta state={state} loading={loading} />
          </div>
          <DayLine state={state} error={error?.message} results={results} />
        </div>
      </div>
    </section>
  );
}

function DayLine({ state, error, results }: { state: DailyState | null; error?: string; results: ResultKey[] }) {
  if (error && !state) return <p className="mt-3 text-sm text-cherry-light">Couldn’t load today’s challenge: {error}</p>;
  if (!state) return <p className="mt-3 h-6" />;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-cream/70 md:justify-start">
      <span className="font-label text-[11px] uppercase tracking-wider text-gold">Daily #{state.challengeNumber}</span>
      {state.shots.length > 0 && <ProgressPips results={results} current={state.complete ? undefined : state.shots.length} size="sm" dark />}
      <span>
        {state.complete ? 'Next in ' : 'Resets in '}
        <Countdown to={state.resetsAt} className="font-display font-bold text-cream" />
      </span>
    </div>
  );
}

function TodayBoard() {
  const { data: board } = useApiData((api) => api.getLeaderboard(undefined, 5));
  return (
    <section aria-labelledby="board-title">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="label text-orchid-dark">{board ? `Daily #${board.challengeNumber}` : 'Today'}</div>
          <h2 id="board-title" className="h-display mt-1 text-2xl">
            Today’s best archers
          </h2>
        </div>
        <Link to="/leaderboard" className="mb-1 shrink-0 text-sm font-bold text-orchid-dark underline decoration-2 underline-offset-4">
          Full board
        </Link>
      </div>
      <div className="mt-3">{board ? <LeaderboardList entries={board.entries} me={board.me} compact /> : <Spinner label="Loading" />}</div>
    </section>
  );
}

function FreeplayTeaser() {
  return (
    <section className="flex items-center gap-4 border-2 border-dashed border-ink/25 px-4 py-3" aria-label="Freeplay — coming soon">
      <PixelIcon name="lock" size={20} className="shrink-0 text-ink-mute" />
      <div className="min-w-0 flex-1">
        <div className="font-display text-lg font-bold text-ink-soft">Freeplay</div>
        <div className="text-sm text-ink-mute">Endless practice from the whole question vault.</div>
      </div>
      <span className="chip shrink-0 bg-coral text-cream">Coming soon</span>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <TitleScreen />
      <main className="mx-auto grid w-full max-w-5xl gap-12 px-4 pt-10 sm:px-6 md:grid-cols-2 md:gap-x-12">
        <TodayBoard />
        <div className="grid content-start gap-10">
          <section aria-labelledby="score-title">
            <div className="flex items-center gap-3">
              <TargetIcon size={36} R={10} />
              <h2 id="score-title" className="h-display text-2xl">
                How scoring works
              </h2>
            </div>
            <div className="mt-3">
              <ScoringLegend />
            </div>
            <Link to="/how-to-play" className="mt-3 inline-block text-sm font-bold text-orchid-dark underline decoration-2 underline-offset-4">
              Full rules
            </Link>
          </section>
        </div>
        <div className="md:col-span-2">
          <FreeplayTeaser />
        </div>
      </main>
      <Footer />
    </>
  );
}
