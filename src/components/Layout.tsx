import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { TargetIcon, Wordmark } from './Art';
import { PixelIcon, type IconName } from './PixelIcon';
import { isMuted, setMuted, sfx, unlockAudio } from '@/audio/sfx';
import { RESULT_COLORS, RESULT_NAMES, RESULT_ORDER } from '@/art/palette';
import { POINTS, SCORING_VERSIONS, CURRENT_SCORING_VERSION } from '@core/scoring.ts';
import { useSession } from '@/auth/SessionProvider';

export function SoundToggle({ dark = false }: { dark?: boolean }) {
  const [muted, setM] = useState(isMuted());
  return (
    <button
      type="button"
      className={dark ? 'icon-btn-dark' : 'icon-btn'}
      aria-pressed={!muted}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      title={muted ? 'Sound off' : 'Sound on'}
      onClick={() => {
        unlockAudio();
        setMuted(!muted);
        setM(!muted);
        if (muted) sfx.click();
      }}
    >
      <PixelIcon name={muted ? 'mute' : 'sound'} />
    </button>
  );
}

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/play', label: 'Daily', icon: 'target' },
  { to: '/leaderboard', label: 'Leaderboard', icon: 'trophy' },
  { to: '/profile', label: 'Profile', icon: 'user' },
];

/** Top bar. `dark` sits on the night stage; desktop shows the four main links. */
export function Header({ dark = false }: { dark?: boolean }) {
  const linkBase = 'px-3 py-2 font-display text-[15px] font-semibold uppercase tracking-wide transition-colors';
  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 pb-2 pt-3 sm:px-6 sm:pt-4">
      <Link to="/" className="shrink-0 transition-transform hover:-translate-y-0.5" aria-label="ORBIA home">
        <Wordmark size="sm" />
      </Link>
      <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            onClick={n.to === '/play' ? unlockAudio : undefined}
            className={({ isActive }) =>
              `${linkBase} ${dark ? (isActive ? 'text-gold' : 'text-cream/80 hover:text-cream') : isActive ? 'text-orchid-dark' : 'text-ink-soft hover:text-ink'}`
            }
          >
            {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        <SoundToggle dark={dark} />
      </div>
    </header>
  );
}

/** Mobile tab bar — Home, Daily, Leaderboard, Profile. Hidden while playing. */
export function BottomNav() {
  const { pathname } = useLocation();
  if (pathname === '/play') return null;
  return (
    <nav
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t-[3px] border-ink bg-night md:hidden"
      aria-label="Main"
      style={{ paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)' }}
    >
      <ul className="mx-auto grid h-16 max-w-md grid-cols-4">
        {NAV.map((n) => (
          <li key={n.to}>
            <NavLink
              to={n.to}
              end={n.end}
              onClick={n.to === '/play' ? unlockAudio : undefined}
              className={({ isActive }) =>
                `flex h-full flex-col items-center justify-center gap-1 ${isActive ? 'text-gold' : 'text-cream/70 active:text-cream'}`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`flex h-8 w-10 items-center justify-center ${n.to === '/play' ? 'bg-gold text-ink' : ''} ${isActive && n.to !== '/play' ? 'bg-white/10' : ''}`} style={n.to === '/play' ? { boxShadow: '0 3px 0 #0f0b1c' } : undefined}>
                    <PixelIcon name={n.icon} size={18} />
                  </span>
                  <span className="font-label text-[9px] uppercase tracking-wider">{n.label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function LocalModeBanner() {
  const { mode } = useSession();
  if (mode !== 'local') return null;
  return (
    <div className="bg-gold-light px-4 py-1 text-center text-[11px] leading-snug text-ink sm:text-xs">
      <strong className="font-bold">Preview mode</strong> · progress is saved on this device only, no global leaderboard yet.
    </div>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto mt-16 w-full max-w-5xl px-4 pb-28 sm:px-6 md:pb-10">
      <div className="dotted-rule mb-5 text-ink/20" />
      <div className="flex flex-col items-center justify-between gap-3 text-sm text-ink-soft sm:flex-row">
        <p className="flex items-center gap-2">
          <TargetIcon size={18} R={6} /> <span className="font-display font-semibold text-ink">ORBIA</span> · New challenge daily at 00:00 UTC
        </p>
        <nav className="flex gap-4" aria-label="Footer">
          <Link to="/how-to-play" className="underline decoration-2 underline-offset-4 hover:text-ink">
            How to play
          </Link>
          <Link to="/leaderboard" className="underline decoration-2 underline-offset-4 hover:text-ink">
            Leaderboard
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/70 p-3 sm:items-center" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="card max-h-[88dvh] w-full max-w-lg overflow-y-auto p-5 animate-slideup focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="h-display text-2xl">{title}</h2>
          <button type="button" className="icon-btn h-9 w-9" onClick={onClose} aria-label="Close">
            <PixelIcon name="close" size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** The five rings, their rule and their points — a visual legend. */
export function ScoringLegend({ dark = false }: { dark?: boolean }) {
  const t = SCORING_VERSIONS[CURRENT_SCORING_VERSION];
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const rule: Record<string, string> = {
    bullseye: 'Exactly right',
    extremely_close: `Within ${pct(t.extremelyClose)}`,
    close: `Within ${pct(t.close)}`,
    far_away: `Within ${pct(t.farAway)}`,
    completely_wrong: 'Further off — a miss',
  };
  return (
    <ul className="grid gap-1.5">
      {RESULT_ORDER.map((k) => (
        <li key={k} className={`flex items-center gap-3 px-2.5 py-2 ${dark ? 'bg-white/5' : 'bg-white/60'}`}>
          <span className="h-4 w-4 shrink-0 border-2 border-ink" style={{ background: RESULT_COLORS[k].base, boxShadow: `inset 2px 2px 0 ${RESULT_COLORS[k].light}` }} />
          <span className="min-w-0 flex-1">
            <span className="font-display text-[15px] font-semibold">{RESULT_NAMES[k]}</span>
            <span className={`ml-2 text-xs ${dark ? 'text-cream/60' : 'text-ink-mute'}`}>{rule[k]}</span>
          </span>
          <span className="font-display text-sm font-bold tabular-nums">{POINTS[k].toLocaleString('en-US')}</span>
        </li>
      ))}
    </ul>
  );
}

/** Back-compat name used by older imports. */
export const ScoringTable = ScoringLegend;

export function HowToPlayContent() {
  return (
    <div className="space-y-5">
      <ol className="grid gap-3 sm:grid-cols-3">
        {[
          ['Estimate', 'Seven tough numerical questions, the same for everyone today.'],
          ['Fire', 'Your answer is your arrow. One shot per question — no do-overs.'],
          ['Score', 'The closer your guess, the closer to the gold. Max 7,000.'],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-3 sm:flex-col sm:gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center border-2 border-ink bg-gold font-display font-bold text-ink">{i + 1}</span>
            <span className="text-sm text-ink-soft">
              <span className="block font-display text-base font-semibold text-ink">{t}</span>
              {d}
            </span>
          </li>
        ))}
      </ol>
      <ScoringLegend />
      <p className="text-xs text-ink-mute">
        Accuracy is relative to the size of the answer. Years and very small numbers use fixed, question-specific scales so nobody gets a free pass.
      </p>
    </div>
  );
}
