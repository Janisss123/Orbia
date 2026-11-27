import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { HeroScene } from '@/components/HeroScene';
import { CountUp, Countdown, ProgressPips, Spinner } from '@/components/Bits';
import { Footer, Header, ScoringLegend } from '@/components/Layout';
import { LeaderboardList } from '@/components/LeaderboardList';
import { PixelIcon } from '@/components/PixelIcon';
import { TargetIcon } from '@/components/Art';
import { useApiData, useSession } from '@/auth/SessionProvider';
import { formatDateLong, formatNumber } from '@/lib/format';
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

  return (
    <section className="stage pb-8 sm:pb-12" aria-labelledby="tagline">
      <Header dark />
      <div className="mx-auto grid w-full max-w-5xl gap-5 px-4 pt-2 sm:px-6 md:grid-cols-[1fr_1.25fr] md:gap-x-10 md:pt-8">
        <div className="animate-fadein md:col-start-1 md:row-start-1 md:self-end">
          <div className="label text-gold/90">The daily estimation game</div>
          <h1 id="tagline" className="h-display mt-2 text-[2.6rem] text-cream sm:text-6xl" style={{ textShadow: '0 4px 0 #0f0b1c' }}>
            How close can you get?
          </h1>
          <p className="mt-3 hidden max-w-sm text-lg text-cream/75 md:block">Seven hard questions. Seven arrows. Your estimate decides where each one lands.</p>
        </div>
        <div className="md:col-start-2 md:row-span-2 md:row-start-1 md:self-center">
          <div className="viewport -mx-4 border-x-0 sm:mx-0 sm:border-x-[3px]">
            <HeroScene />
            {state && (
              <div className="pointer-events-none absolute left-2 top-2 bg-night/80 px-2 py-1">
                <span className="font-label text-[10px] uppercase tracking-wider text-gold">Daily #{state.challengeNumber}</span>
              </div>
            )}
            {state && state.shots.length > 0 && (
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-night/80 p-1.5">
                <ProgressPips results={results} current={state.complete ? undefined : state.shots.length} size="sm" dark />
              </div>
            )}
          </div>
        </div>
        <div className="md:col-start-1 md:row-start-2 md:self-start md:pt-2">
          <PlayCta state={state} loading={loading} />
          <DayLine state={state} error={error?.message} />
        </div>
      </div>
    </section>
  );
}

function DayLine({ state, error }: { state: DailyState | null; error?: string }) {
  if (error && !state) return <p className="mt-3 text-center text-sm text-cherry-light md:text-left">Couldn’t load today’s challenge: {error}</p>;
  if (!state) return <p className="mt-3 h-5" />;
  return (
    <p className="mt-3 text-center text-sm text-cream/70 md:text-left">
      {formatDateLong(state.date)} · same 7 questions for everyone ·{' '}
      {state.complete ? 'next in ' : 'resets in '}
      <Countdown to={state.resetsAt} className="font-display font-bold text-cream" />
    </p>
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

function StatsStrip() {
  const { mode, user } = useSession();
  const { data: p } = useApiData((api) => api.getProfile());
  const s = p?.stats;
  if (!s || (s.challengesCompleted === 0 && s.shots === 0)) return null;
  const items: [string, number, 'flame' | 'trophy' | 'calendar' | 'target'][] = [
    ['Streak', s.effectiveStreak, 'flame'],
    ['Best', s.bestScore, 'trophy'],
    ['Played', s.challengesCompleted, 'calendar'],
    ['Bullseyes', s.counts.bullseye, 'target'],
  ];
  return (
    <section aria-labelledby="stats-title">
      <div className="flex items-end justify-between gap-3">
        <h2 id="stats-title" className="h-display text-2xl">
          Your record
        </h2>
        <Link to="/profile" className="mb-1 text-sm font-bold text-orchid-dark underline decoration-2 underline-offset-4">
          Profile
        </Link>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {items.map(([label, value, icon]) => (
          <div key={label} className="card-soft flex flex-col items-center gap-1 px-1 py-3 text-center">
            <PixelIcon name={icon} size={16} className={icon === 'flame' ? 'text-coral-dark' : 'text-orchid'} />
            <span className="font-display text-xl font-bold leading-none tabular-nums">
              <CountUp value={value} duration={700} />
            </span>
            <span className="label text-[9px] text-ink-mute">{label}</span>
          </div>
        ))}
      </div>
      {user?.isGuest && mode === 'supabase' && (
        <p className="mt-2 text-xs text-ink-mute">
          Guest progress lives in this browser.{' '}
          <Link to="/profile" className="font-bold text-orchid-dark underline">
            Save it with an account
          </Link>
          .
        </p>
      )}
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
          <StatsStrip />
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
