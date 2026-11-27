import type { LeaderboardEntry } from '@core/types.ts';
import { formatNumber } from '@/lib/format';

const PODIUM = ['#f6c445', '#c9c5d2', '#cf9259'];

function Rank({ rank }: { rank: number }) {
  const podium = rank <= 3;
  return (
    <span
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center font-display text-sm font-bold tabular-nums ${podium ? 'border-2 border-ink text-ink' : 'text-ink-mute'}`}
      style={podium ? { background: PODIUM[rank - 1], boxShadow: 'inset 2px 2px 0 rgba(255,255,255,.5)' } : undefined}
    >
      {rank}
    </span>
  );
}

function Row({ e, highlight }: { e: LeaderboardEntry; highlight: boolean }) {
  return (
    <div
      className={`flex items-center gap-3 px-2.5 py-2 ${highlight ? 'bg-orchid-light/35 outline outline-2 -outline-offset-2 outline-orchid' : ''}`}
      aria-current={highlight ? 'true' : undefined}
    >
      <Rank rank={e.rank} />
      <span className="min-w-0 flex-1 truncate font-medium">
        {e.displayName}
        {e.isMe && <span className="label ml-2 text-orchid-dark">you</span>}
      </span>
      <span className="font-display text-[15px] font-bold tabular-nums">{formatNumber(e.score)}</span>
    </div>
  );
}

export function LeaderboardList({
  entries,
  me,
  compact = false,
  emptyText = 'No finished runs yet today. Be the first on the board!',
}: {
  entries: LeaderboardEntry[];
  me?: (LeaderboardEntry & { percentile: number | null }) | null;
  compact?: boolean;
  emptyText?: string;
}) {
  if (entries.length === 0) return <p className={`text-ink-soft ${compact ? 'py-3' : 'py-8 text-center'}`}>{emptyText}</p>;
  const meVisible = entries.some((e) => e.isMe);
  return (
    <div>
      <ol className="divide-y-2 divide-dashed divide-ink/10">
        {entries.map((e, i) => (
          <li key={`${e.rank}-${i}`}>
            <Row e={e} highlight={e.isMe} />
          </li>
        ))}
      </ol>
      {me && !meVisible && (
        <div className="mt-2 border-t-2 border-ink/20 pt-2" aria-label="Your position">
          <Row e={me} highlight />
        </div>
      )}
    </div>
  );
}
