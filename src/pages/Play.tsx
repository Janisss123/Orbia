import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ArcheryGame, ShotSpec } from '@/game/ArcheryGame';
import { useSession } from '@/auth/SessionProvider';
import { ApiError } from '@/api/types';
import { parseAnswerInput } from '@core/scoring.ts';
import type { DailyState, ShotResult, SubmitResponse } from '@core/types.ts';
import { CountUp, ErrorBox, ProgressPips, ResultBanner, ResultChip, Spinner } from '@/components/Bits';
import { Modal, HowToPlayContent, SoundToggle } from '@/components/Layout';
import { PixelIcon } from '@/components/PixelIcon';
import { RESULT_COLORS, type ResultKey } from '@/art/palette';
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
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-3 pb-8 pt-3 sm:px-6">
      {/* Top bar */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link to="/" className="icon-btn" aria-label="Back to home">
          <PixelIcon name="back" />
        </Link>
        <div className="flex min-w-0 flex-col items-center gap-1">
          <ProgressPips results={results} current={phase === 'aiming' || phase === 'firing' ? q?.index : undefined} />
          <div className="label text-ink-soft">
            {state ? `Daily #${state.challengeNumber}` : 'ORBIA'} · <CountUp value={state?.totalScore ?? 0} duration={600} className="text-ink" /> pts
          </div>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            className={`icon-btn ${fastPref ? 'bg-gold' : ''}`}
            aria-pressed={fastPref}
            aria-label={fastPref ? 'Fast arrows on' : 'Fast arrows off'}
            title="Fast arrows (skip long animations)"
            onClick={() => setFastPref(!fastPref)}
          >
            <PixelIcon name="bolt" />
          </button>
          <SoundToggle />
          <button type="button" className="icon-btn hidden sm:inline-flex" aria-label="How to play" onClick={() => setHelp(true)}>
            <PixelIcon name="help" />
          </button>
        </div>
      </div>

      {/* Scene */}
      <div ref={sceneRef} className="panel scroll-mt-3 p-0">
        <div
          className="relative w-full select-none bg-sky"
          style={{ aspectRatio: '3 / 2' }}
          onPointerDown={() => phase === 'firing' && gameRef.current?.skip()}
        >
          <div ref={hostRef} className="pixel absolute inset-0" data-testid="game-host" />
          {!gameReady && (
            <div className="absolute inset-0 flex items-center justify-center bg-sky">
              <Spinner label="Stringing the bow" />
            </div>
          )}
          {banner && (
            <div className="absolute inset-x-0 top-[8%] flex justify-center" aria-live="assertive">
              <ResultBanner result={banner.result} points={banner.points} />
            </div>
          )}
          {phase === 'firing' && !fast && <div className="label absolute bottom-2 right-2 bg-cream/80 px-1.5 py-1 text-ink-soft">tap to skip</div>}
        </div>
      </div>

      {state?.inGrace && (
        <p className="mt-3 border-2 border-ink bg-gold-light px-3 py-2 text-sm">
          A new day has started (UTC). You can still finish this run until 01:00 UTC.
        </p>
      )}

      {/* Question / result card */}
      <div className="mt-4">
        {!state ? (
          <div className="panel p-6">
            <Spinner label="Loading today’s questions" />
          </div>
        ) : phase === 'revealed' && lastShot ? (
          <RevealCard shot={lastShot} complete={state.complete} onNext={next} nextRef={nextRef} />
        ) : q ? (
          <form className="panel p-4 sm:p-6" onSubmit={fire} noValidate>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="label text-ink-soft">
                Question {questionNumber} / {state.totalQuestions}
              </span>
              <span className="chip bg-sky text-ink">{CATEGORY_LABELS[q.category] ?? q.category}</span>
            </div>
            <h1 className="mt-3 font-display text-2xl font-semibold leading-snug sm:text-[1.75rem]" id="question-text">
              {q.text}
            </h1>
            <div className="mt-5 flex items-stretch gap-2">
              <button
                type="button"
                className="btn btn-cream h-14 w-12 shrink-0 px-0 text-xl"
                aria-label="Toggle negative number"
                disabled={phase !== 'aiming'}
                onClick={() => setInput((v) => (v.trim().startsWith('-') ? v.trim().slice(1) : `-${v.trim()}`))}
              >
                ±
              </button>
              <label className="relative flex-1">
                <span className="sr-only">Your estimate{q.unit ? ` in ${q.unit}` : ''}</span>
                <input
                  ref={inputRef}
                  className="input-pixel h-14 pr-24 text-2xl tabular-nums"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  maxLength={24}
                  placeholder={q.unit === 'year' ? 'Year' : 'Your estimate'}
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
                  <span className="pointer-events-none absolute right-3 top-1/2 max-w-[5.5rem] -translate-y-1/2 truncate text-lg text-ink-soft">{q.unit}</span>
                )}
              </label>
            </div>
            <div id="answer-help" className="mt-2 min-h-[1.5rem] text-sm" aria-live="polite">
              {inputError ? (
                <span className="font-semibold text-cherry-dark">{inputError}</span>
              ) : preview !== null && input.trim() ? (
                <span className="text-ink-soft">
                  Firing at <strong className="text-ink">{formatAnswer(preview, q.unit, q.decimals)}</strong>
                </span>
              ) : (
                <span className="text-ink-mute">One arrow, no do-overs. Press Enter to fire.</span>
              )}
            </div>
            {submitError && (
              <div className="mt-2 border-2 border-ink bg-cherry-light/40 px-3 py-2 text-sm" role="alert">
                {submitError.message}
                {submitError.code === 'challenge_closed' && (
                  <button type="button" className="btn btn-gold ml-3 h-9 px-3 text-sm" onClick={onRestart}>
                    Load new ORBIA
                  </button>
                )}
              </div>
            )}
            <button type="submit" className="btn btn-gold mt-3 h-14 w-full text-xl" disabled={phase !== 'aiming' || !input.trim() || !canFire} data-testid="fire">
              <PixelIcon name="arrow" size={20} />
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
  const pct = shot.correctAnswer !== 0 && shot.result !== 'bullseye' ? Math.abs(shot.difference / shot.correctAnswer) * 100 : null;
  return (
    <div className="panel overflow-hidden p-0 animate-rise" data-testid="reveal">
      <div className="flex items-center justify-between gap-3 border-b-[3px] border-ink px-4 py-3" style={{ background: c.base }}>
        <ResultChip result={shot.result} className="bg-cream text-ink" />
        <span className="font-display text-2xl font-bold" style={{ color: shot.result === 'bullseye' ? '#271f35' : '#fbf5ea' }}>
          +{formatNumber(shot.points)}
        </span>
      </div>
      <div className="p-4 sm:p-6">
        <p className="text-ink-soft">{shot.text}</p>
        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div className="border-2 border-ink bg-white/70 p-3">
            <dt className="label text-ink-soft">Your answer</dt>
            <dd className="mt-1 break-words font-display text-lg font-bold tabular-nums sm:text-xl">{formatAnswer(shot.playerAnswer, shot.unit, shot.decimals)}</dd>
          </div>
          <div className="border-2 border-ink p-3" style={{ background: '#ffe58f' }}>
            <dt className="label text-ink-soft">Correct answer</dt>
            <dd className="mt-1 break-words font-display text-lg font-bold tabular-nums sm:text-xl">{formatAnswer(shot.correctAnswer, shot.unit, shot.decimals)}</dd>
          </div>
          <div className="col-span-2 border-2 border-ink bg-white/70 p-3 sm:col-span-1">
            <dt className="label text-ink-soft">Difference</dt>
            <dd className="mt-1 font-display text-xl font-bold tabular-nums">
              {formatDifference(shot.difference, shot.unit, shot.decimals)}
              {pct !== null && pct < 1000 && <span className="ml-1 text-sm font-medium text-ink-soft">({pct < 10 ? pct.toFixed(1) : Math.round(pct)}%)</span>}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-ink-mute">
          Source: {shot.source}
          {shot.reference ? ` · as of ${shot.reference}` : ''}
        </p>
        <button ref={nextRef} type="button" className="btn btn-purple mt-4 h-14 w-full text-xl" onClick={onNext} data-testid="next">
          {complete ? 'See results' : 'Next question'} <span aria-hidden="true">→</span>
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
