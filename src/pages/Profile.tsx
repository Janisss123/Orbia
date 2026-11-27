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
      <div className="card p-5">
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
      <div className="card p-5">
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
    <div className="card p-5">
      <SectionTitle kicker="Guest">{existing ? 'Sign in' : 'Save your progress'}</SectionTitle>
      <p className="text-ink-soft">
        {existing
          ? 'Signing in to another account switches to that account’s progress. Results played as this guest stay with the guest.'
          : 'You’re playing as a guest. Progress is stored in this browser and may be lost if you clear site data. Add an email to keep your streak, stats and leaderboard name — everything you’ve played so far comes with you.'}
      </p>
      <form className="mt-4 grid gap-2" onSubmit={submit}>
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
    <form onSubmit={save} className="card p-5">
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
      <section className="stage pb-7">
        <Header dark />
        <div className="mx-auto w-full max-w-4xl px-4 pt-3 sm:px-6">
          {profile && s ? (
            <>
              <div className="flex items-center gap-4">
                <TargetIcon size={60} R={14} />
                <div className="min-w-0">
                  <div className="label text-gold/90">{profile.isGuest ? 'Guest archer' : 'Archer'}</div>
                  <h1 className="h-display truncate text-3xl text-cream sm:text-4xl" style={{ textShadow: '0 3px 0 #0f0b1c' }}>
                    {profile.label}
                  </h1>
                </div>
              </div>
              <div className="mt-6 grid grid-cols-4 gap-2 text-center">
                {(
                  [
                    ['Streak', s.effectiveStreak, 'flame'],
                    ['Best', s.bestScore, 'trophy'],
                    ['Played', s.challengesCompleted, 'calendar'],
                    ['Bullseyes', s.counts.bullseye, 'target'],
                  ] as const
                ).map(([label, value, icon]) => (
                  <div key={label} className="flex flex-col items-center gap-1.5 bg-white/5 px-1 py-3">
                    <PixelIcon name={icon} size={16} className={icon === 'flame' ? 'text-coral' : 'text-gold'} />
                    <span className="font-display text-xl font-bold leading-none text-cream tabular-nums">
                      <CountUp value={value} duration={700} />
                    </span>
                    <span className="label text-[9px] text-cream/60">{label}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <Spinner label="Loading profile" />
          )}
        </div>
      </section>
      <main className="mx-auto grid w-full max-w-4xl gap-10 px-4 pt-8 sm:px-6 md:grid-cols-[1.3fr_1fr]">
        {error || (!loading && (!profile || !s)) ? (
          <ErrorBox message={error?.message ?? 'Could not load your profile.'} />
        ) : profile && s ? (
          <>
            <div className="grid content-start gap-10">
              <section aria-labelledby="acc-title">
                <h2 id="acc-title" className="h-display text-2xl">
                  Accuracy
                </h2>
                <p className="mt-1 text-sm text-ink-mute">
                  {formatNumber(totalShots)} arrows · longest streak {s.longestStreak} · {formatNumber(s.totalPoints)} points · avg {s.averagePoints}/shot · {Math.round(s.hitRate * 100)}% on target
                </p>
                {totalShots === 0 ? (
                  <p className="mt-3 text-ink-soft">Your accuracy profile appears after your first arrow.</p>
                ) : (
                  <ul className="mt-4 grid gap-2">
                    {RESULT_ORDER.map((k) => {
                      const n = s.counts[k];
                      const pct = totalShots ? (n / totalShots) * 100 : 0;
                      return (
                        <li key={k} className="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-3">
                          <span className="text-sm">{RESULT_NAMES[k]}</span>
                          <span className="relative h-4 bg-ink/10">
                            <span className="absolute inset-y-0 left-0" style={{ width: `${pct}%`, background: RESULT_COLORS[k].base }} />
                          </span>
                          <span className="text-right font-display font-bold tabular-nums">{n}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              <section aria-labelledby="hist-title">
                <h2 id="hist-title" className="h-display text-2xl">
                  History
                </h2>
                {profile.history.length === 0 ? (
                  <p className="mt-2 text-ink-soft">
                    Finished days show up here.{' '}
                    <Link to="/play" className="font-bold text-orchid-dark underline decoration-2 underline-offset-2">
                      Play today’s ORBIA
                    </Link>
                  </p>
                ) : (
                  <ul className="mt-2 divide-y-2 divide-dashed divide-ink/10">
                    {profile.history.map((h) => (
                      <li key={h.date}>
                        <Link to={`/results/${h.date}`} className="flex items-center gap-3 py-2.5 hover:bg-white/50">
                          <span className="w-20 shrink-0">
                            <span className="block font-display font-semibold">#{h.challengeNumber}</span>
                            <span className="text-xs text-ink-mute">{formatDateShort(h.date)}</span>
                          </span>
                          <span className="flex-1">
                            <ProgressPips results={h.results as ResultKey[]} size="sm" />
                          </span>
                          <span className="font-display text-lg font-bold tabular-nums">{formatNumber(h.score)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            <div className="grid content-start gap-6">
              {!profile.isGuest && <NameEditor profile={profile} onSaved={(p) => setData(p)} />}
              <AccountPanel />
            </div>
          </>
        ) : null}
      </main>
      <Footer />
    </>
  );
}
