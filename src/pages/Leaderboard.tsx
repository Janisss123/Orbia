import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApiData } from '@/auth/SessionProvider';
import { ErrorBox, Spinner } from '@/components/Bits';
import { Footer, Header } from '@/components/Layout';
import { LeaderboardList } from '@/components/LeaderboardList';
import { PixelIcon } from '@/components/PixelIcon';
import { addDays, challengeNumber, utcDate } from '@core/dates.ts';
import { formatDateLong, formatNumber } from '@/lib/format';
import { unlockAudio } from '@/audio/sfx';

export default function LeaderboardPage() {
  const today = useMemo(() => utcDate(new Date()), []);
  const [date, setDate] = useState(today);
  const { data, error, loading } = useApiData((api) => api.getLeaderboard(date, 100), [date]);
  const days = [
    { d: today, label: 'Today' },
    { d: addDays(today, -1), label: 'Yesterday' },
  ];
  return (
    <>
      <section className="stage pb-6">
        <Header dark />
        <div className="mx-auto w-full max-w-2xl px-4 pt-3 sm:px-6">
          <div className="label text-cream/60">
            Daily #{challengeNumber(date)} · {formatDateLong(date)} · UTC
          </div>
          <h1 className="h-display mt-2 flex items-center gap-3 text-4xl text-cream" style={{ textShadow: '0 4px 0 #0f0b1c' }}>
            <PixelIcon name="trophy" size={30} className="text-gold" /> Leaderboard
          </h1>
          <div className="mt-5 inline-flex border-2 border-night-line bg-white/5 p-1" role="tablist" aria-label="Day">
            {days.map(({ d, label }) => (
              <button
                key={d}
                role="tab"
                aria-selected={date === d}
                className={`h-9 px-4 font-display text-sm font-semibold uppercase tracking-wide ${date === d ? 'bg-gold text-ink' : 'text-cream/70 hover:text-cream'}`}
                onClick={() => setDate(d)}
              >
                {label}
              </button>
            ))}
          </div>
          {data?.me && (
            <p className="mt-4 text-cream/80">
              You’re <strong className="font-display text-gold">#{data.me.rank}</strong> with <strong className="font-display text-cream">{formatNumber(data.me.score)}</strong>
              {data.me.percentile !== null && (
                <>
                  {' '}
                  — better than <strong className="font-display text-cream">{data.me.percentile}%</strong> of players
                </>
              )}
              .
            </p>
          )}
        </div>
      </section>
      <main className="mx-auto w-full max-w-2xl px-4 pt-6 sm:px-6">
        {loading && !data ? (
          <Spinner label="Loading leaderboard" />
        ) : error ? (
          <ErrorBox message={error.message} />
        ) : data ? (
          <>
            <LeaderboardList
              entries={data.entries}
              me={data.me}
              emptyText={date === today ? 'No finished runs yet today. Be the first on the board!' : 'Nobody finished that day.'}
            />
            {!data.me && date === today && (
              <Link to="/play" onClick={unlockAudio} className="btn-hero mt-6 w-full" data-testid="play-from-board">
                <PixelIcon name="arrow" size={22} /> Play today’s ORBIA
              </Link>
            )}
            <p className="mt-6 text-xs text-ink-mute">
              {formatNumber(data.totalPlayers)} {data.totalPlayers === 1 ? 'player has' : 'players have'} finished. Only complete 7/7 runs count. Ties share a rank; the earlier
              finisher is listed first. Guests appear anonymously.
            </p>
          </>
        ) : null}
      </main>
      <Footer />
    </>
  );
}
