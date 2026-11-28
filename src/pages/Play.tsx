import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ArcheryGame, ShotSpec } from '@/game/ArcheryGame';
import { useSession } from '@/auth/SessionProvider';
import { ApiError } from '@/api/types';
import { parseAnswerInput } from '@core/scoring.ts';
import type { DailyState, ShotResult, SubmitResponse } from '@core/types.ts';
import { CountUp, ErrorBox, ProgressPips, ResultBanner, Spinner } from '@/components/Bits';
import { Modal, HowToPlayContent, SoundToggle } from '@/components/Layout';
import { PixelIcon } from '@/components/PixelIcon';
import { RESULT_COLORS, RESULT_NAMES, type ResultKey } from '@/art/palette';
import { CATEGORY_LABELS, formatAnswer, formatDifference, formatNumber } from '@/lib/format';
import { usePref, useReducedMotion } from '@/lib/prefs';
import { sfx, unlockAudio } from '@/audio/sfx';

type Phase = 'loading' | 'aiming' | 'firing' | 'revealed';

export default function Play() {
  const [round, setRound] = useState(0);
  return <PlayRound key={round} onRestart={() => setRound((r) => r + 1)} />;
}

function PlayRound({ onRestart }: { onRestart: () => void }) {
  const { api, status, error: sessionError } = useSession();
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const [fastPref, setFastPref] = usePref('orbia.fast', false);
  const fast = fastPref || reduced;

  const [state, setState] = useState<DailyState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [input, setInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<ApiError | null>(null);
  const [lastShot, setLastShot] = useState<ShotResult | null>(null);
  const [banner, setBanner] = useState<{ result: ResultKey; points: number } | null>(null);
  const [help, setHelp] = useState(false);
  const [gameReady, setGameReady] = useState(false);
  // If the archery scene is slow to load, let people play without animation after 8 s.
  const [gameTimedOut, setGameTimedOut] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setGameTimedOut(true), 8000);
    return () => clearTimeout(t);
  }, []);
  const canFire = gameReady || gameTimedOut;

  const gameRef = useRef<ArcheryGame | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // 1. load today's state
  useEffect(() => {
    if (!api) return;
    let alive = true;
    api
      .getState()
      .then((s) => {
        if (!alive) return;
        if (s.complete) navigate('/results', { replace: true });
        else {
          setState(s);
          setPhase('aiming');
        }
      })
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [api, navigate]);

  // 2. one Phaser instance per challenge date; destroyed on unmount
  const date = state?.date;
  const version = state?.scoringVersion;
  useEffect(() => {
    if (!date || !version || !hostRef.current) return;
    const host = hostRef.current;
    let disposed = false;
    let game: ArcheryGame | null = null;
    void import('@/game/ArcheryGame').then(async ({ ArcheryGame }) => {
      if (disposed) return;
      game = await ArcheryGame.create(host, { date, scoringVersion: version, reducedMotion: reduced });
      if (disposed) {
        game.destroy();
        return;
      }
      gameRef.current = game;
      if (import.meta.env.DEV) (window as unknown as { __orbiaGame?: ArcheryGame }).__orbiaGame = game;
      setGameReady(true);
    });
    return () => {
      disposed = true;
      game?.destroy();
      gameRef.current = null;
      setGameReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, version]);

  // restore arrows already in the target (interrupted session)
  const restored = useRef(false);
  useEffect(() => {
    if (gameReady && state && !restored.current) {
      gameRef.current?.restore(state.shots.map(toSpec));
      restored.current = true;
    }
  }, [gameReady, state]);

  // focus the input on devices with a real keyboard
  useEffect(() => {
    if (phase === 'aiming' && window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus();
    if (phase === 'revealed') nextRef.current?.focus({ preventScroll: true });
  }, [phase, state?.current?.index]);

  const fire = useCallback(
    async (e?: FormEvent) => {
      e?.preventDefault();
      if (phase !== 'aiming' || !state?.current || !api || !canFire) return;
      const value = parseAnswerInput(input);
      if (value === null) {
        setInputError('Enter a number — digits only, e.g. 8849 or 2.5');
        return;
      }
      unlockAudio();
      setInputError(null);
      setSubmitError(null);
      setPhase('firing');
      inputRef.current?.blur();
      if (window.matchMedia?.('(max-width: 767px)').matches) sceneRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });

      const request: Promise<SubmitResponse> = api.submit(state.date, state.current.index, value);
      let response: SubmitResponse | null = null;
      const spec = request.then((r) => {
        response = r;
        return toSpec(r.shot);
      });
      try {
        const game = gameRef.current;
        if (game) {
          await game.shoot(spec, {
            fast,
            onImpact: () => response && setBanner({ result: response.shot.result, points: response.shot.points }),
          });
        }
        const r = response ?? (await request);
        if (!game) setBanner({ result: r.shot.result, points: r.shot.points });
        setLastShot(r.shot);
        setState(r.state);
        setPhase('revealed');
      } catch (err) {
        setSubmitError(err instanceof ApiError ? err : new ApiError('internal', 'Something went wrong. Please try again.'));
        setPhase('aiming');
      }
    },
    [api, canFire, fast, input, phase, reduced, state],
  );

  const next = useCallback(() => {
    if (phase !== 'revealed' || !state) return;
    setBanner(null);
    setLastShot(null);
    if (state.complete) {
      sfx.complete();
      navigate('/results');
      return;
    }
    setInput('');
    setPhase('aiming');
  }, [navigate, phase, state]);

  // keyboard: Enter advances, Space/Escape skips the animation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase === 'revealed' && e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
        e.preventDefault();
        next();
      } else if (phase === 'firing' && (e.key === ' ' || e.key === 'Escape' || e.key === 'Enter')) {
        e.preventDefault();
        gameRef.current?.skip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, phase]);

  if (status === 'error' || (sessionError && !api)) {
    return <Shell><ErrorBox message={sessionError ?? 'Could not start ORBIA.'} action={<Link to="/" className="btn btn-cream h-11 px-5">Home</Link>} /></Shell>;
  }
  if (loadError) {
    return (
      <Shell>
        <ErrorBox
          title="Couldn’t load today’s ORBIA"
          message={loadError}
          action={
            <button className="btn btn-gold h-11 px-5" onClick={onRestart}>
              Try again
            </button>
          }
        />
      </Shell>
    );
  }

  const results = (state?.shots.map((s) => s.result) ?? []) as ResultKey[];
  const q = state?.current;
  const preview = parseAnswerInput(input);
  const questionNumber = phase === 'revealed' && lastShot ? lastShot.index + 1 : (q?.index ?? 0) + 1;

  return (
    <div className="flex min-h-dvh flex-col">
      {/* ── Stage: compact header + the range ── */}
      <div className="stage">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-3 pb-2.5 pt-3 sm:px-6">
          <Link to="/" className="icon-btn-dark" aria-label="Leave to home">
            <PixelIcon name="back" />
          </Link>
          <div className="flex min-w-0 flex-col items-center gap-1.5">
            <ProgressPips results={results} current={phase === 'aiming' || phase === 'firing' ? q?.index : undefined} dark />
            <div className="label text-cream/60">{state ? `Daily #${state.challengeNumber}` : 'ORBIA'}</div>
          </div>
          <div className="flex items-center gap-1.5">
            <ScoreBadge score={state?.totalScore ?? 0} gain={phase === 'revealed' ? lastShot?.points ?? null : null} />
          </div>
        </div>
        <div className="mx-auto w-full max-w-3xl sm:px-6">
          <div ref={sceneRef} className="viewport scroll-mt-2 border-x-0 sm:border-x-[3px]">
            <div
              className="relative w-full select-none bg-sky"
              style={{ aspectRatio: '3 / 2' }}
              onPointerDown={() => phase === 'firing' && gameRef.current?.skip()}
            >
              <div ref={hostRef} className="pixel absolute inset-0" data-testid="game-host" />
              {!gameReady && (
                <div className="stage absolute inset-0 flex items-center justify-center">
                  <Spinner label="Stringing the bow" />
                </div>
              )}
              {banner && (
                <div className="absolute inset-x-0 top-[6%] flex justify-center" aria-live="assertive">
                  <ResultBanner result={banner.result} points={banner.points} />
                </div>
              )}
              {phase === 'firing' && !fast && <div className="label absolute bottom-2 right-2 bg-night/70 px-1.5 py-1 text-cream/80">tap to skip</div>}
            </div>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-3xl items-center justify-end gap-1.5 px-3 py-2 sm:px-6">
          <button
            type="button"
            className={`flex h-8 items-center gap-1.5 px-2 font-label text-[10px] uppercase tracking-wider ${fastPref ? 'bg-gold text-ink' : 'text-cream/70 hover:text-cream'}`}
            aria-pressed={fastPref}
            title="Fast arrows (shorter animations)"
            onClick={() => setFastPref(!fastPref)}
          >
            <PixelIcon name="bolt" size={14} /> Fast {fastPref ? 'on' : 'off'}
          </button>
          <button type="button" className="flex h-8 items-center gap-1.5 px-2 font-label text-[10px] uppercase tracking-wider text-cream/70 hover:text-cream" onClick={() => setHelp(true)}>
            <PixelIcon name="help" size={14} /> Rules
          </button>
          <SoundToggle dark />
        </div>
      </div>

      {state?.inGrace && (
        <p className="mx-auto mt-3 w-full max-w-3xl bg-gold-light px-4 py-2 text-sm">A new day has started (UTC). You can still finish this run until 01:00 UTC.</p>
      )}

      {/* ── Question / reveal ── */}
      <div className="mx-auto w-full max-w-3xl flex-1 px-3 pb-8 pt-4 sm:px-6">
        {!state ? (
          <Spinner label="Loading today’s questions" />
        ) : phase === 'revealed' && lastShot ? (
          <RevealCard key={lastShot.index} shot={lastShot} complete={state.complete} onNext={next} nextRef={nextRef} />
        ) : q ? (
          <form key={q.index} className="animate-slideup" onSubmit={fire} noValidate>
            <div className="flex items-center justify-between gap-2">
              <span className="label text-ink-mute">
                Question {questionNumber} of {state.totalQuestions}
              </span>
              <span className="chip border-ink/30 text-ink-soft">{CATEGORY_LABELS[q.category] ?? q.category}</span>
            </div>
            <h1 className="mt-3 font-body text-[1.45rem] font-bold leading-snug text-ink sm:text-[1.75rem]" id="question-text">
              {q.text}
            </h1>
            <div className="mt-5 flex items-stretch gap-2">
              <button
                type="button"
                className="btn btn-cream h-16 w-12 shrink-0 px-0 text-2xl"
                aria-label="Toggle negative number"
                disabled={phase !== 'aiming'}
                onClick={() => setInput((v) => (v.trim().startsWith('-') ? v.trim().slice(1) : `-${v.trim()}`))}
              >
                ±
              </button>
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Your estimate{q.unit ? ` in ${q.unit}` : ''}</span>
                <input
                  ref={inputRef}
                  className="input-pixel h-16 pr-24 text-[1.75rem] tabular-nums"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  maxLength={24}
                  placeholder={q.unit === 'year' ? 'Year' : 'Estimate'}
                  aria-describedby="question-text answer-help"
                  aria-invalid={inputError ? true : undefined}
                  disabled={phase !== 'aiming'}
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value.replace(/[^0-9.,\s\-−+']/g, ''));
                    setInputError(null);
                  }}
                  data-testid="answer-input"
                />
                {q.unit && q.unit !== 'number' && q.unit !== 'year' && (
                  <span className="pointer-events-none absolute right-3 top-1/2 max-w-[6rem] -translate-y-1/2 truncate font-body text-base font-bold text-ink-mute">{q.unit}</span>
                )}
              </label>
            </div>
            <div id="answer-help" className="mt-2 min-h-[1.4rem] text-sm" aria-live="polite">
              {inputError ? (
                <span className="font-bold text-cherry-dark">{inputError}</span>
              ) : preview !== null && input.trim() ? (
                <span className="text-ink-soft">
                  Firing at <strong className="font-display text-ink">{formatAnswer(preview, q.unit, q.decimals)}</strong>
                </span>
              ) : null}
            </div>
            {submitError && (
              <div className="mt-2 flex flex-wrap items-center gap-3 bg-cherry-light/30 px-3 py-2 text-sm" role="alert">
                {submitError.message}
                {submitError.code === 'challenge_closed' && (
                  <button type="button" className="btn btn-gold h-9 px-3 text-sm" onClick={onRestart}>
                    Load new ORBIA
                  </button>
                )}
              </div>
            )}
            <button type="submit" className="btn-hero mt-3 w-full" disabled={phase !== 'aiming' || !input.trim() || !canFire} data-testid="fire">
              <PixelIcon name="arrow" size={24} />
              {phase === 'firing' ? 'Firing…' : canFire ? 'Fire' : 'Preparing the range…'}
            </button>
          </form>
        ) : null}
      </div>

      <Modal open={help} onClose={() => setHelp(false)} title="How to play">
        <HowToPlayContent />
      </Modal>
    </div>
  );
}

/** Running score with a floating "+points" after each shot. */
function ScoreBadge({ score, gain }: { score: number; gain: number | null }) {
  return (
    <div className="relative flex min-w-[4.5rem] flex-col items-end">
      <span className="font-display text-xl font-bold leading-none text-gold tabular-nums">
        <CountUp value={score} duration={700} />
      </span>
      <span className="label mt-1 text-cream/60">/ 7,000</span>
      {gain !== null && gain > 0 && (
        <span key={score} className="pointer-events-none absolute -bottom-5 right-0 animate-floatup font-display text-sm font-bold text-gold-light">
          +{formatNumber(gain)}
        </span>
      )}
    </div>
  );
}

function RevealCard({
  shot,
  complete,
  onNext,
  nextRef,
}: {
  shot: ShotResult;
  complete: boolean;
  onNext: () => void;
  nextRef: React.RefObject<HTMLButtonElement>;
}) {
  const c = RESULT_COLORS[shot.result];
  const fg = shot.result === 'bullseye' ? '#271f35' : '#fbf5ea';
  const pct = shot.correctAnswer !== 0 && shot.result !== 'bullseye' ? Math.abs(shot.difference / shot.correctAnswer) * 100 : null;
  return (
    <div className="card overflow-hidden animate-slideup" data-testid="reveal">
      <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ background: c.base, color: fg, boxShadow: `inset 0 3px 0 ${c.light}, inset 0 -3px 0 ${c.dark}` }}>
        <span className="h-display text-2xl">{RESULT_NAMES[shot.result]}</span>
        <span className="h-display text-2xl tabular-nums">
          +<CountUp value={shot.points} duration={600} />
        </span>
      </div>
      <div className="p-4 sm:p-5">
        <div className="label text-ink-mute">Correct answer</div>
        <div className="h-display mt-1.5 break-words text-[2rem] leading-none text-ink sm:text-4xl">{formatAnswer(shot.correctAnswer, shot.unit, shot.decimals)}</div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-ink-soft">
          <span>
            You: <strong className="font-display text-ink">{formatAnswer(shot.playerAnswer, shot.unit, shot.decimals)}</strong>
          </span>
          <span>
            {shot.difference === 0 ? (
              <strong className="text-ink">Exact!</strong>
            ) : (
              <>
                Off by <strong className="font-display text-ink">{formatDifference(shot.difference, shot.unit, shot.decimals).replace(/^[+−]/, '')}</strong>
                {pct !== null && pct < 1000 && <span className="ml-1">({pct < 10 ? pct.toFixed(1) : Math.round(pct)}%)</span>}
              </>
            )}
          </span>
        </div>
        <p className="mt-3 line-clamp-2 text-xs text-ink-mute">
          {shot.text} · Source: {shot.source}
          {shot.reference ? ` (${shot.reference})` : ''}
        </p>
        <button ref={nextRef} type="button" className={`btn mt-4 h-14 w-full text-xl ${complete ? 'btn-gold' : 'btn-purple'}`} onClick={onNext} data-testid="next">
          {complete ? 'See your results' : 'Next question'} <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-xl px-4 py-10">{children}</div>;
}

function toSpec(s: ShotResult): ShotSpec {
  return { index: s.index, questionId: s.questionId, result: s.result, error: s.error };
}
