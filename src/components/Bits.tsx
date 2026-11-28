import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RESULT_COLORS, RESULT_LABELS, RESULT_NAMES, type ResultKey } from '@/art/palette';
import { formatCountdown, formatNumber } from '@/lib/format';
import { useNow, useReducedMotion } from '@/lib/prefs';
import { sfx } from '@/audio/sfx';

/** Animated number that counts up to `value`. */
export function CountUp({ value, duration = 1200, tick = false, className = '' }: { value: number; duration?: number; tick?: boolean; className?: string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduced) {
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    let lastTick = 0;
    const step = (now: number) => {
      const f = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - f) ** 3;
      const v = Math.round(a + (value - a) * eased);
      setShown(v);
      if (tick && now - lastTick > 70 && f < 1) {
        sfx.tick();
        lastTick = now;
      }
      if (f < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, reduced, tick]);
  return <span className={`tabular-nums ${className}`}>{formatNumber(shown)}</span>;
}

export function Countdown({ to, className = '' }: { to: string; className?: string }) {
  const now = useNow(1000);
  return <span className={`tabular-nums ${className}`}>{formatCountdown(Date.parse(to) - now)}</span>;
}

/** Seven progress squares coloured by result. `dark` for the night stage. */
export function ProgressPips({
  results,
  current,
  total = 7,
  size = 'md',
  dark = false,
}: {
  results: ResultKey[];
  current?: number;
  total?: number;
  size?: 'sm' | 'md' | 'lg';
  dark?: boolean;
}) {
  const dim = size === 'sm' ? 'h-3 w-3' : size === 'lg' ? 'h-7 w-7' : 'h-[18px] w-[18px]';
  return (
    <div className="flex items-center gap-1" role="list" aria-label="Shot results">
      {Array.from({ length: total }, (_, i) => {
        const r = results[i];
        const isCurrent = current === i && !r;
        return (
          <span
            key={i}
            role="listitem"
            aria-label={r ? `Question ${i + 1}: ${RESULT_NAMES[r]}` : `Question ${i + 1}: not answered`}
            className={`${dim} border-2 ${dark ? 'border-[#0f0b1c]' : 'border-ink'} ${isCurrent ? 'animate-blink' : ''} ${r ? 'animate-pop' : ''}`}
            style={
              r
                ? { background: RESULT_COLORS[r].base, boxShadow: `inset 2px 2px 0 ${RESULT_COLORS[r].light}` }
                : isCurrent
                  ? { background: dark ? '#fbf5ea' : '#fbf5ea', boxShadow: dark ? '0 0 0 2px #f6c445' : undefined }
                  : { background: dark ? 'rgba(255,255,255,0.1)' : 'rgba(39,31,53,0.08)' }
            }
          />
        );
      })}
    </div>
  );
}

export function ResultChip({ result, className = '' }: { result: ResultKey; className?: string }) {
  const c = RESULT_COLORS[result];
  return (
    <span className={`chip ${className}`} style={{ background: c.base, color: result === 'bullseye' ? '#271f35' : '#fbf5ea' }}>
      {RESULT_NAMES[result]}
    </span>
  );
}

/** Big animated category banner shown over the scene after impact. */
export function ResultBanner({ result, points }: { result: ResultKey; points: number }) {
  const c = RESULT_COLORS[result];
  const fg = result === 'bullseye' ? '#271f35' : '#fbf5ea';
  return (
    <div className="pointer-events-none flex flex-col items-center gap-1.5 animate-pop">
      <div
        className={`h-display px-3.5 py-1.5 tracking-wide ${result === 'bullseye' ? 'text-[2.1rem] sm:text-5xl' : result === 'completely_wrong' ? 'text-xl sm:text-3xl' : 'text-[1.65rem] sm:text-4xl'}`}
        style={{ background: c.base, color: fg, border: '3px solid #0f0b1c', boxShadow: `inset 3px 3px 0 ${c.light}, inset -3px -3px 0 ${c.dark}, 0 5px 0 #0f0b1c` }}
      >
        {RESULT_LABELS[result]}
      </div>
      <div
        className={`h-display ${result === 'bullseye' ? 'animate-bob text-[2.6rem] sm:text-6xl' : 'text-2xl sm:text-3xl'}`}
        style={{
          textShadow: '2px 0 #0f0b1c,-2px 0 #0f0b1c,0 2px #0f0b1c,0 -2px #0f0b1c,3px 3px #0f0b1c',
          color: result === 'bullseye' ? '#f6c445' : points ? '#ffe58f' : '#bfbbc7',
        }}
      >
        +<CountUp value={points} duration={result === 'bullseye' ? 700 : 500} />
      </div>
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10" role="status" aria-live="polite">
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-3 w-3 animate-bob border-2 border-ink bg-gold" style={{ animationDelay: `${i * 160}ms` }} />
        ))}
      </div>
      <span className="label text-ink-soft">{label}…</span>
    </div>
  );
}

export function ErrorBox({ title = 'Something went wrong', message, action }: { title?: string; message: string; action?: ReactNode }) {
  return (
    <div className="panel p-5 text-center" role="alert">
      <p className="font-display text-xl font-bold">{title}</p>
      <p className="mt-2 text-ink-soft">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, kicker }: { children: ReactNode; kicker?: string }) {
  return (
    <div className="mb-3">
      {kicker && <div className="label mb-1 text-orchid-dark">{kicker}</div>}
      <h2 className="font-display text-2xl font-bold leading-tight">{children}</h2>
    </div>
  );
}
