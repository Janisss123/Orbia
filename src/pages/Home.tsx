import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { HeroScene } from '@/components/HeroScene';
import { Wordmark } from '@/components/Art';
import { CountUp, Countdown, ProgressPips, SectionTitle, Spinner } from '@/components/Bits';
import { Footer, Header, HowToPlayContent } from '@/components/Layout';
import { LeaderboardList } from '@/components/LeaderboardList';
import { PixelIcon } from '@/components/PixelIcon';
import { useApiData, useSession } from '@/auth/SessionProvider';
import { formatDateLong, formatNumber } from '@/lib/format';
import { unlockAudio } from '@/audio/sfx';
import type { DailyState } from '@core/types.ts';
import type { ResultKey } from '@/art/palette';

function PlayCta({ state, loading }: { state: DailyState | null; loading: boolean }) {
  if (loading && !state) {
    return (
      <button className="btn btn-gold h-16 w-full px-8 text-2xl sm:w-auto" disabled>
        Loading…
      </button>
    );
  }
  if (state?.complete) {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Link to="/results" className="btn btn-purple h-16 px-8 text-xl">
          <PixelIcon name="trophy" size={20} /> View results
        </Link>
        <div className="text-ink-soft">
          You scored <strong className="text-ink">{formatNumber(state.totalScore)}</strong> today.
          <br />
          Next ORBIA in <Countdown to={state.resetsAt} className="font-semibold text-ink" />
        </div>
      </div>
    );
  }
  const started = (state?.shots.length ?? 0) > 0;
  return (
    <Link to="/play" onClick={unlockAudio} className="btn btn-gold h-16 w-full px-8 text-2xl sm:w-auto" data-testid="play-daily">
      <PixelIcon name="arrow" size={22} />
      {started ? `Continue · ${state!.shots.length}/7` : 'Play daily'}
    </Link>
  );
}

function ModeCards() {
  return (
    <section className="grid gap-4 sm:grid-cols-2" aria-label="Game modes">
      <Link to="/play" onClick={unlockAudio} className="panel group block p-5 transition-transform hover:-translate-y-0.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="label text-orchid-dark">Mode 01</div>
            <h3 className="mt-1 font-display text-3xl font-bold">DAILY</h3>
          </div>
          <span className="chip bg-moss text-cream">Live</span>
        </div>
        <p className="mt-2 text-ink-soft">Seven questions. Same for every player on Earth. One arrow each.</p>
        <div className="mt-4 flex items-center gap-2 font-semibold text-ink">
          Play now <span className="transition-transform group-hover:translate-x-1">→</span>
        </div>
      </Link>
      <div className="panel relative overflow-hidden p-5 pb-16 sm:pb-5" aria-disabled="true" aria-label="Freeplay — coming soon">
        <div className="pointer-events-none select-none opacity-60">
          <div className="label text-ink-mute">Mode 02</div>
          <h3 className="mt-1 font-display text-3xl font-bold text-ink-soft">FREEPLAY</h3>
          <p className="mt-2 text-ink-soft">Endless practice rounds from the whole question vault.</p>
        </div>
        <div className="absolute right-4 top-4 flex items-center gap-1.5">
          <PixelIcon name="lock" size={16} className="text-ink-soft" />
        </div>
        <div
          className="absolute -right-8 bottom-6 rotate-[-8deg] border-[3px] border-ink bg-coral px-10 py-1 font-display text-lg font-bold tracking-widest text-cream"
          style={{ boxShadow: '3px 3px 0 #271f35' }}
        >
          COMING SOON
        </div>
      </div>
    </section>
  );
}

function StatsCard() {
  const { user, mode } = useSession();
  const { data: profile } = useApiData((api) => api.getProfile());
  const s = profile?.stats;
  const hasPlayed = (s?.challengesCompleted ?? 0) > 0 || (s?.shots ?? 0) > 0;
  return (
    <div className="panel p-5">
      <SectionTitle kicker={user?.isGuest ? (mode === 'local' ? 'This device' : 'Guest') : 'Your archer'}>Your stats</SectionTitle>
      {!profile ? (
        <Spinner label="Loading stats" />
      ) : !hasPlayed ? (
        <p className="text-ink-soft">Finish today’s seven shots to start your streak. Every day you complete in a row adds a flame.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Streak" value={s!.effectiveStreak} icon="flame" accent="#f27b67" />
          <Stat label="Best day" value={s!.bestScore} icon="trophy" accent="#f6c445" />
          <Stat label="Completed" value={s!.challengesCompleted} icon="calendar" accent="#7f5ae0" />
          <Stat label="Bullseyes" value={s!.counts.bullseye} icon="arrow" accent="#5cb45c" />
        </div>
      )}
      {user?.isGuest && mode === 'supabase' && (
        <p className="mt-4 text-sm text-ink-soft">
          Playing as a guest — progress lives in this browser.{' '}
          <Link to="/profile" className="font-semibold text-orchid-dark underline decoration-2 underline-offset-2">
            Save it with an account
          </Link>
          .
        </p>
      )}
    </div>
  );
}

function Stat({ label, value, icon, accent }: { label: string; value: number; icon: 'flame' | 'trophy' | 'calendar' | 'arrow'; accent: string }) {
  return (
    <div className="flex items-center gap-3 border-2 border-ink bg-white/70 p-3">
      <span className="flex h-9 w-9 items-center justify-center border-2 border-ink" style={{ background: accent }}>
        <PixelIcon name={icon} size={18} className="text-ink" />
      </span>
      <div>
        <div className="font-display text-2xl font-bold leading-none tabular-nums">
          <CountUp value={value} duration={700} />
        </div>
        <div className="label mt-1 text-ink-soft">{label}</div>
      </div>
    </div>
  );
}

export default function Home() {
  const { data: state, loading, error, reload } = useApiData((api) => api.getState());
  // a new ORBIA starts at 00:00 UTC — refresh without needing a page reload
  useEffect(() => {
    if (!state) return;
    const ms = Date.parse(state.resetsAt) - Date.now() + 1500;
    if (ms > 2 ** 31 - 1) return;
    const t = setTimeout(reload, Math.max(1000, ms));
    return () => clearTimeout(t);
  }, [state, reload]);
  const { data: board } = useApiData((api) => api.getLeaderboard(undefined, 10));
  const results = (state?.shots.map((s) => s.result) ?? []) as ResultKey[];

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-5xl space-y-8 px-4 pt-4 sm:px-6">
        <section className="grid items-center gap-6 md:grid-cols-[1fr_1.15fr] md:gap-10" aria-labelledby="tagline">
          <div className="animate-rise">
            <div className="label mb-3 text-orchid-dark">The daily estimation game</div>
            <Wordmark size="xl" />
            <h1 id="tagline" className="mt-5 font-display text-3xl font-bold leading-tight sm:text-4xl">
              How close can you get?
            </h1>
            <p className="mt-3 max-w-md text-lg text-ink-soft">
              Answer seven numerical questions. Every estimate fires an arrow — the closer your guess, the closer it lands to the gold.
            </p>
            <div className="mt-6">
              <PlayCta state={state} loading={loading} />
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-soft">
              {state ? (
                <>
                  <span className="chip bg-cream">Daily #{state.challengeNumber}</span>
                  <span>{formatDateLong(state.date)} (UTC)</span>
                  {!state.complete && (
                    <span>
                      Resets in <Countdown to={state.resetsAt} className="font-semibold text-ink" />
                    </span>
                  )}
                </>
              ) : error ? (
                <span>Could not load today’s challenge. {error.message}</span>
              ) : null}
            </div>
            {state && state.shots.length > 0 && (
              <div className="mt-4">
                <ProgressPips results={results} current={state.complete ? undefined : state.shots.length} />
              </div>
            )}
          </div>
          <div className="panel overflow-hidden p-0">
            <HeroScene />
          </div>
        </section>

        <ModeCards />

        <section className="grid gap-6 md:grid-cols-2">
          <div className="panel p-5">
            <SectionTitle kicker={board ? `Daily #${board.challengeNumber} · UTC` : 'Today'}>Today’s leaderboard</SectionTitle>
            {board ? <LeaderboardList entries={board.entries} me={board.me} /> : <Spinner label="Loading leaderboard" />}
            <Link to="/leaderboard" className="mt-3 inline-block text-sm font-semibold text-orchid-dark underline decoration-2 underline-offset-2">
              See the full leaderboard →
            </Link>
          </div>
          <StatsCard />
        </section>

        <section className="panel p-5 sm:p-7" aria-labelledby="how">
          <SectionTitle kicker="Rules">
            <span id="how">How to play</span>
          </SectionTitle>
          <HowToPlayContent />
        </section>
      </main>
      <Footer />
    </>
  );
}
