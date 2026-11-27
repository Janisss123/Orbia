import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Wordmark } from './Art';
import { PixelIcon } from './PixelIcon';
import { isMuted, setMuted, sfx, unlockAudio } from '@/audio/sfx';
import { useSession } from '@/auth/SessionProvider';
import { RESULT_COLORS, RESULT_NAMES, RESULT_ORDER } from '@/art/palette';
import { POINTS, SCORING_VERSIONS, CURRENT_SCORING_VERSION } from '@core/scoring.ts';

export function SoundToggle() {
  const [muted, setM] = useState(isMuted());
  return (
    <button
      type="button"
      className="icon-btn"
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

export function Header({ right }: { right?: ReactNode }) {
  const { user, mode } = useSession();
  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 pb-2 pt-4 sm:px-6">
      <Link to="/" className="shrink-0 transition-transform hover:-translate-y-0.5" aria-label="ORBIA home">
        <Wordmark size="sm" />
      </Link>
      <nav className="flex items-center gap-2" aria-label="Main">
        {right}
        <NavLink to="/leaderboard" className="icon-btn" aria-label="Leaderboard" title="Leaderboard">
          <PixelIcon name="trophy" />
        </NavLink>
        <SoundToggle />
        <NavLink
          to="/profile"
          className="btn btn-cream h-10 px-2.5 text-sm normal-case"
          aria-label={user?.isGuest ? 'Profile (playing as guest)' : 'Profile'}
        >
          <PixelIcon name="user" />
          <span className="hidden sm:inline">{user && !user.isGuest ? 'Profile' : mode === 'local' ? 'Stats' : 'Sign in'}</span>
        </NavLink>
      </nav>
    </header>
  );
}

export function LocalModeBanner() {
  const { mode } = useSession();
  if (mode !== 'local') return null;
  return (
    <div className="border-b-[3px] border-ink bg-gold-light px-4 py-1.5 text-center text-xs text-ink sm:text-sm">
      <strong className="font-semibold">Local mode</strong> — no backend is configured, so progress is saved on this device only and there is no global leaderboard.
    </div>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto mt-12 w-full max-w-5xl px-4 pb-10 sm:px-6">
      <div className="dotted-rule mb-5 opacity-30" />
      <div className="flex flex-col items-center justify-between gap-3 text-sm text-ink-soft sm:flex-row">
        <p>
          <span className="font-semibold text-ink">ORBIA</span> · How close can you get? · New challenge daily at 00:00 UTC
        </p>
        <nav className="flex gap-4" aria-label="Footer">
          <Link to="/how-to-play" className="underline decoration-2 underline-offset-4 hover:text-ink">
            How to play
          </Link>
          <Link to="/leaderboard" className="underline decoration-2 underline-offset-4 hover:text-ink">
            Leaderboard
          </Link>
          <Link to="/profile" className="underline decoration-2 underline-offset-4 hover:text-ink">
            Profile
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-3 sm:items-center" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="panel max-h-[88dvh] w-full max-w-lg overflow-y-auto p-5 animate-rise focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold">{title}</h2>
          <button type="button" className="icon-btn h-9 w-9" onClick={onClose} aria-label="Close">
            <PixelIcon name="close" size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ScoringTable() {
  const t = SCORING_VERSIONS[CURRENT_SCORING_VERSION];
  const rule: Record<string, string> = {
    bullseye: 'Exactly right',
    extremely_close: `Within ${t.extremelyClose * 100}%`,
    close: `Within ${t.close * 100}%`,
    far_away: `Within ${t.farAway * 100}%`,
    completely_wrong: 'Further off — the arrow misses',
  };
  return (
    <ul className="space-y-1.5">
      {RESULT_ORDER.map((k) => (
        <li key={k} className="flex items-center gap-3 border-2 border-ink bg-white/70 px-2 py-1.5">
          <span className="h-5 w-5 shrink-0 border-2 border-ink" style={{ background: RESULT_COLORS[k].base, boxShadow: `inset 2px 2px 0 ${RESULT_COLORS[k].light}` }} />
          <span className="flex-1">
            <span className="font-semibold">{RESULT_NAMES[k]}</span>
            <span className="block text-xs text-ink-soft">{rule[k]}</span>
          </span>
          <span className="font-display text-lg font-bold tabular-nums">{POINTS[k].toLocaleString('en-US')}</span>
        </li>
      ))}
    </ul>
  );
}

export function HowToPlayContent() {
  return (
    <div className="space-y-4 text-ink-soft">
      <ol className="space-y-2">
        {[
          ['Seven questions a day', 'Everyone in the world gets the same seven numerical questions. A new set arrives at 00:00 UTC.'],
          ['Make your estimate', 'Type a number and fire. Your archer shoots the moment you submit — one arrow per question, no do-overs.'],
          ['The closer, the closer', 'Accuracy decides where the arrow lands. Hit the exact answer for a golden BULLSEYE.'],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center border-2 border-ink bg-gold font-bold text-ink">{i + 1}</span>
            <span>
              <span className="block font-semibold text-ink">{t}</span>
              {d}
            </span>
          </li>
        ))}
      </ol>
      <ScoringTable />
      <p className="text-sm">
        Accuracy is measured relative to the size of the answer, so 54 countries and 8,849 metres are judged fairly. Years and very small numbers use fixed, question-specific
        scales. A perfect day scores <strong className="text-ink">7,000</strong>.
      </p>
    </div>
  );
}
