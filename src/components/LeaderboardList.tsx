import type { LeaderboardEntry } from '@core/types.ts';
import { formatNumber } from '@/lib/format';

function Medal({ rank }: { rank: number }) {
  const bg = rank === 1 ? '#f6c445' : rank === 2 ? '#bfbbc7' : rank === 3 ? '#cf9259' : 'transparent';
  return (
    <span
      className="inline-flex h-7 min-w-7 items-center justify-center px-1 font-display text-sm font-bold tabular-nums"
      style={{ background: bg, border: rank <= 3 ? '2px solid #271f35' : undefined }}
    >
      {rank}
    </span>
  );
}

export function LeaderboardList({
  entries,
  me,
  emptyText = 'No finished runs yet today. Be the first on the board!',
}: {
  entries: LeaderboardEntry[];
  me?: (LeaderboardEntry & { percentile: number | null }) | null;
  emptyText?: string;
}) {
  if (entries.length === 0) return <p className="py-6 text-center text-ink-soft">{emptyText}</p>;
  const meVisible = entries.some((e) => e.isMe);
  return (
    <div>
      <ol className="divide-y-2 divide-dashed divide-ink/20">
        {entries.map((e, i) => (
          <li
            key={`${e.rank}-${i}`}
            className={`flex items-center gap-3 px-2 py-2 ${e.isMe ? 'bg-orchid-light/40 outline outline-2 outline-orchid' : ''}`}
            aria-current={e.isMe ? 'true' : undefined}
          >
            <Medal rank={e.rank} />
            <span className="min-w-0 flex-1 truncate font-medium">
              {e.displayName}
              {e.isMe && <span className="label ml-2 text-orchid-dark">you</span>}
            </span>
            <span className="font-display font-bold tabular-nums">{formatNumber(e.score)}</span>
          </li>
        ))}
      </ol>
      {me && !meVisible && (
        <div className="mt-2 flex items-center gap-3 border-t-[3px] border-ink bg-orchid-light/40 px-2 py-2" aria-label="Your position">
          <Medal rank={me.rank} />
          <span className="min-w-0 flex-1 truncate font-medium">
            {me.displayName}
            <span className="label ml-2 text-orchid-dark">you</span>
          </span>
          <span className="font-display font-bold tabular-nums">{formatNumber(me.score)}</span>
        </div>
      )}
    </div>
  );
}
