import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApiData } from '@/auth/SessionProvider';
import { ErrorBox, SectionTitle, Spinner } from '@/components/Bits';
import { Footer, Header } from '@/components/Layout';
import { LeaderboardList } from '@/components/LeaderboardList';
import { addDays, utcDate } from '@core/dates.ts';
import { formatDateLong, formatNumber } from '@/lib/format';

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
      <Header />
      <main className="mx-auto w-full max-w-2xl px-4 pt-4 sm:px-6">
        <div className="panel p-5 sm:p-6">
          <SectionTitle kicker={data ? `Daily #${data.challengeNumber} · ${formatDateLong(data.date)} · UTC` : 'Leaderboard'}>Global leaderboard</SectionTitle>
          <div className="mb-4 flex gap-2" role="tablist" aria-label="Day">
            {days.map(({ d, label }) => (
              <button
                key={d}
                role="tab"
                aria-selected={date === d}
                className={`btn h-10 px-4 text-sm ${date === d ? 'btn-ink' : 'btn-cream'}`}
                onClick={() => setDate(d)}
              >
                {label}
              </button>
            ))}
          </div>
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
              <p className="mt-4 text-sm text-ink-soft">
                {formatNumber(data.totalPlayers)} {data.totalPlayers === 1 ? 'player has' : 'players have'} finished this challenge. Only completed 7/7 runs count. Ties share a rank; the
                earlier finisher is listed first. Guests appear anonymously.
              </p>
              {data.me?.percentile !== null && data.me?.percentile !== undefined && (
                <p className="mt-2 font-semibold">You beat {data.me.percentile}% of players.</p>
              )}
              {!data.me && date === today && (
                <Link to="/play" className="btn btn-gold mt-4 h-12 w-full text-lg">
                  Play today’s ORBIA
                </Link>
              )}
            </>
          ) : null}
        </div>
      </main>
      <Footer />
    </>
  );
}
