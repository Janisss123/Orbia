import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useApiData, useSession } from '@/auth/SessionProvider';
import { TargetIcon } from '@/components/Art';
import { CountUp, ErrorBox, ProgressPips, SectionTitle, Spinner } from '@/components/Bits';
import { Footer, Header } from '@/components/Layout';
import { PixelIcon } from '@/components/PixelIcon';
import { RESULT_COLORS, RESULT_NAMES, RESULT_ORDER, type ResultKey } from '@/art/palette';
import { formatDateShort, formatNumber } from '@/lib/format';
import { validateDisplayName } from '@core/names.ts';
import type { Profile } from '@core/types.ts';

function AccountPanel() {
  const { user, auth, mode } = useSession();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [existing, setExisting] = useState(false);

  if (mode === 'local') {
    return (
      <div className="panel p-5">
        <SectionTitle kicker="Accounts">Local mode</SectionTitle>
        <p className="text-ink-soft">
          This copy of ORBIA isn’t connected to the online service, so accounts, global rankings and cross-device sync are switched off. Your stats are saved on this device.
        </p>
      </div>
    );
  }
  if (!auth || !user) return null;

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (!user.isGuest) {
    return (
      <div className="panel p-5">
        <SectionTitle kicker="Account">Signed in</SectionTitle>
        {user.email && <p className="text-ink-soft">Signed in as {user.email} (only visible to you).</p>}
        <button className="btn btn-cream mt-4 h-11 px-5" disabled={busy} onClick={() => run(() => auth.signOut(), 'Signed out.')}>
          Sign out
        </button>
      </div>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setMsg({ ok: false, text: 'Please enter a valid email address.' });
      return;
    }
    if (existing) void run(() => auth.signInWithEmail(email), 'Check your inbox for a sign-in link.');
    else void run(() => auth.upgradeWithEmail(email), 'Check your inbox to confirm — your guest progress will be kept.');
  };

  return (
    <div className="panel p-5">
      <SectionTitle kicker="Guest">{existing ? 'Sign in' : 'Save your progress'}</SectionTitle>
      <p className="text-ink-soft">
        {existing
          ? 'Signing in to another account switches to that account’s progress. Results played as this guest stay with the guest.'
          : 'You’re playing as a guest. Progress is stored in this browser and may be lost if you clear site data. Add an email to keep your streak, stats and leaderboard name — everything you’ve played so far comes with you.'}
      </p>
      <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={submit}>
        <label className="flex-1">
          <span className="sr-only">Email</span>
          <input className="input-pixel h-12 text-lg" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <button className="btn btn-purple h-12 px-5" disabled={busy}>
          {existing ? 'Email me a link' : 'Save progress'}
        </button>
      </form>
      {auth.providers.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {auth.providers.map((p) => (
            <button
              key={p}
              className="btn btn-cream h-11 px-4 text-sm"
              disabled={busy}
              onClick={() => run(() => auth.withProvider(p), 'Redirecting…')}
            >
              Continue with {p[0].toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
      )}
      <button className="mt-3 text-sm font-semibold text-orchid-dark underline decoration-2 underline-offset-2" onClick={() => setExisting(!existing)}>
        {existing ? 'New here? Save this guest’s progress instead' : 'Already have an account? Sign in'}
      </button>
      {msg && (
        <p className={`mt-3 text-sm font-semibold ${msg.ok ? 'text-moss-dark' : 'text-cherry-dark'}`} role="status">
          {msg.text}
        </p>
      )}
    </div>
  );
}

function NameEditor({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const { api } = useSession();
  const [name, setName] = useState(profile.displayName ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const v = validateDisplayName(name);
    if (!v.ok) return setMsg({ ok: false, text: v.error });
    setBusy(true);
    try {
      const p = await api!.setName(v.value);
      onSaved(p);
      setMsg({ ok: true, text: 'Saved! This is how you appear on leaderboards.' });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="mt-4">
      <label className="label text-ink-soft" htmlFor="display-name">
        Display name
      </label>
      <div className="mt-1.5 flex gap-2">
        <input id="display-name" className="input-pixel h-11 flex-1 text-lg" maxLength={16} value={name} onChange={(e) => setName(e.target.value)} placeholder="3–16 characters" />
        <button className="btn btn-gold h-11 px-4" disabled={busy}>
          Save
        </button>
      </div>
      {msg && <p className={`mt-2 text-sm font-semibold ${msg.ok ? 'text-moss-dark' : 'text-cherry-dark'}`}>{msg.text}</p>}
    </form>
  );
}

export default function ProfilePage() {
  const { data: profile, error, loading, setData } = useApiData((api) => api.getProfile());
  const s = profile?.stats;
  const totalShots = s?.shots ?? 0;

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-4xl space-y-6 px-4 pt-4 sm:px-6">
        {loading && !profile ? (
          <Spinner label="Loading profile" />
        ) : error || !profile || !s ? (
          <ErrorBox message={error?.message ?? 'Could not load your profile.'} />
        ) : (
          <>
            <section className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
              <div className="panel p-5">
                <div className="flex items-center gap-4">
                  <TargetIcon size={64} R={14} />
                  <div className="min-w-0">
                    <div className="label text-orchid-dark">{profile.isGuest ? 'Guest archer' : 'Archer'}</div>
                    <h1 className="truncate font-display text-3xl font-bold">{profile.label}</h1>
                  </div>
                </div>
                {!profile.isGuest && <NameEditor profile={profile} onSaved={(p) => setData(p)} />}
                <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-2 xl:grid-cols-4">
                  {[
                    ['Streak', s.effectiveStreak, 'flame'],
                    ['Longest', s.longestStreak, 'flame'],
                    ['Completed', s.challengesCompleted, 'calendar'],
                    ['Best day', s.bestScore, 'trophy'],
                    ['Total points', s.totalPoints, 'trophy'],
                    ['Bullseyes', s.counts.bullseye, 'arrow'],
                    ['Avg / shot', s.averagePoints, 'arrow'],
                    ['Hit rate %', Math.round(s.hitRate * 100), 'arrow'],
                  ].map(([label, value]) => (
                    <div key={label as string} className="min-w-0 border-2 border-ink bg-white/70 p-2.5">
                      <div className="truncate font-display text-xl font-bold leading-none tabular-nums">
                        <CountUp value={value as number} duration={700} />
                      </div>
                      <div className="label mt-1.5 text-ink-soft">{label}</div>
                    </div>
                  ))}
                </div>
              </div>
              <AccountPanel />
            </section>

            <section className="panel p-5">
              <SectionTitle kicker={`${formatNumber(totalShots)} arrows fired`}>Accuracy</SectionTitle>
              {totalShots === 0 ? (
                <p className="text-ink-soft">No shots yet. Your accuracy profile appears after your first arrow.</p>
              ) : (
                <ul className="space-y-2">
                  {RESULT_ORDER.map((k) => {
                    const n = s.counts[k];
                    const pct = totalShots ? (n / totalShots) * 100 : 0;
                    return (
                      <li key={k} className="flex items-center gap-3">
                        <span className="w-36 shrink-0 text-sm">{RESULT_NAMES[k]}</span>
                        <span className="relative h-5 flex-1 border-2 border-ink bg-white/60">
                          <span className="absolute inset-y-0 left-0" style={{ width: `${pct}%`, background: RESULT_COLORS[k].base }} />
                        </span>
                        <span className="w-14 text-right font-display font-bold tabular-nums">{n}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="panel p-5">
              <SectionTitle kicker="Last 30 days played">History</SectionTitle>
              {profile.history.length === 0 ? (
                <p className="text-ink-soft">
                  Completed challenges show up here.{' '}
                  <Link to="/play" className="font-semibold text-orchid-dark underline decoration-2 underline-offset-2">
                    Play today’s ORBIA
                  </Link>
                </p>
              ) : (
                <ul className="divide-y-2 divide-dashed divide-ink/20">
                  {profile.history.map((h) => (
                    <li key={h.date}>
                      <Link to={`/results/${h.date}`} className="flex items-center gap-3 py-2.5 hover:bg-white/50">
                        <span className="w-24 shrink-0">
                          <span className="block font-semibold">#{h.challengeNumber}</span>
                          <span className="text-xs text-ink-soft">{formatDateShort(h.date)}</span>
                        </span>
                        <span className="flex-1">
                          <ProgressPips results={h.results as ResultKey[]} size="sm" />
                        </span>
                        <span className="font-display text-lg font-bold tabular-nums">{formatNumber(h.score)}</span>
                        <PixelIcon name="back" size={14} className="rotate-180 text-ink-soft" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
