import { addDays, challengeNumber, isAttemptOpen, isDateString, nextResetAt, utcDate } from './dates.ts';
import { anonymousLabel, validateDisplayName } from './names.ts';
import { buildComparison, rankRows } from './ranking.ts';
import {
  CURRENT_SCORING_VERSION,
  MAX_DAILY_SCORE,
  QUESTIONS_PER_DAY,
  emptyCounts,
  isValidAnswer,
  scoreAnswer,
} from './scoring.ts';
import { selectDailyQuestions } from './selection.ts';
import { effectiveStreak } from './streak.ts';
import {
  GameError,
  type AnswerRecord,
  type AttemptRecord,
  type ChallengeRecord,
  type DailyState,
  type HistoryEntry,
  type Leaderboard,
  type PlayerStats,
  type Profile,
  type PublicQuestion,
  type Question,
  type ResultCategory,
  type ResultsSummary,
  type ShotResult,
  type SubmitResponse,
} from './types.ts';

export interface Player {
  userId: string;
  isGuest: boolean;
}

export interface RecordAnswerInput {
  userId: string;
  date: string;
  scoringVersion: string;
  index: number;
  questionId: string;
  answer: number;
  result: ResultCategory;
  points: number;
  error: number;
}

export type RecordAnswerStatus = 'inserted' | 'duplicate' | 'out_of_order';

export interface RecordAnswerOutcome {
  status: RecordAnswerStatus;
  attempt: AttemptRecord;
  /** The stored answer at `index` (the pre-existing one on a duplicate). */
  answer: AnswerRecord | null;
}

export interface ScoreRow {
  userId: string;
  score: number;
  completedAt: string;
  displayName: string | null;
  isGuest: boolean;
}

/**
 * Persistence boundary. `recordAnswer` MUST be atomic: create the attempt if
 * needed, reject anything but the next index, insert the answer, update the
 * attempt total and — on the 7th answer — mark completion and update the
 * player's statistics and streak, all in one transaction.
 */
export interface Repo {
  getChallenge(date: string): Promise<ChallengeRecord | null>;
  /** Insert if absent and return whatever is stored (published sets are immutable). */
  insertChallengeIfAbsent(rec: ChallengeRecord): Promise<ChallengeRecord>;
  /** Most recent usage date per question id over the `days` before `date`. */
  getRecentUsage(date: string, days: number): Promise<Record<string, string>>;
  listActiveQuestions(): Promise<Question[]>;
  getQuestions(ids: string[]): Promise<Question[]>;
  getAttempt(userId: string, date: string): Promise<AttemptRecord | null>;
  getAnswers(attemptId: string): Promise<AnswerRecord[]>;
  recordAnswer(input: RecordAnswerInput): Promise<RecordAnswerOutcome>;
  getStats(userId: string): Promise<PlayerStats | null>;
  /** Counts over *completed* attempts for `date` only. */
  countScores(date: string, score: number): Promise<{ higher: number; lower: number; total: number }>;
  /** Completed attempts for `date`, best first (score desc, completedAt asc, userId asc). */
  topScores(date: string, limit: number): Promise<ScoreRow[]>;
  getDisplayName(userId: string): Promise<string | null>;
  /** Returns 'taken' when another player already uses the name (case-insensitive). */
  setDisplayName(userId: string, name: string): Promise<'ok' | 'taken'>;
  listCompletedAttempts(userId: string, limit: number): Promise<AttemptRecord[]>;
  getAnswersForAttempts(attemptIds: string[]): Promise<AnswerRecord[]>;
  /** Returns false when the caller exceeded `limit` requests in the window. */
  checkRateLimit?(userId: string, bucket: string, limit: number, windowSeconds: number): Promise<boolean>;
}

const RECENT_USAGE_DAYS = 120;

export function toPublicQuestion(q: Question, index: number): PublicQuestion {
  return {
    index,
    id: q.id,
    text: q.text,
    unit: q.unit,
    category: q.category,
    decimals: q.decimals,
  };
}

function toShot(a: AnswerRecord, q: Question): ShotResult {
  return {
    index: a.index,
    questionId: q.id,
    text: q.text,
    unit: q.unit,
    decimals: q.decimals,
    playerAnswer: a.answer,
    correctAnswer: q.answer,
    difference: a.answer - q.answer,
    result: a.result,
    points: a.points,
    error: a.error,
    reference: q.reference,
    source: q.source,
  };
}

export class GameService {
  constructor(
    private repo: Repo,
    private clock: () => Date = () => new Date(),
  ) {}

  /** Get the published challenge for a date, publishing it first if needed. */
  async ensureChallenge(date: string): Promise<ChallengeRecord> {
    const existing = await this.repo.getChallenge(date);
    if (existing) return existing;
    const pool = await this.repo.listActiveQuestions();
    const usage = await this.repo.getRecentUsage(date, RECENT_USAGE_DAYS);
    const questionIds = selectDailyQuestions(pool, date, usage);
    return this.repo.insertChallengeIfAbsent({
      date,
      questionIds,
      scoringVersion: CURRENT_SCORING_VERSION,
      publishedAt: this.clock().toISOString(),
    });
  }

  /**
   * The challenge this player should be playing right now: today's, unless they
   * have an unfinished run from yesterday that is still inside the grace window.
   */
  private async activeDate(player: Player, now: Date): Promise<{ date: string; inGrace: boolean }> {
    const today = utcDate(now);
    const yesterday = addDays(today, -1);
    if (isAttemptOpen(yesterday, now)) {
      const prev = await this.repo.getAttempt(player.userId, yesterday);
      if (prev && !prev.completedAt) return { date: yesterday, inGrace: true };
    }
    return { date: today, inGrace: false };
  }

  private async buildState(player: Player, date: string, inGrace: boolean, now: Date): Promise<DailyState> {
    const challenge = await this.ensureChallenge(date);
    const attempt = await this.repo.getAttempt(player.userId, date);
    const answers = attempt ? await this.repo.getAnswers(attempt.id) : [];
    answers.sort((a, b) => a.index - b.index);
    const questions = await this.repo.getQuestions(challenge.questionIds);
    const byId = new Map(questions.map((q) => [q.id, q]));
    const shots = answers.map((a) => toShot(a, byId.get(a.questionId)!));
    const nextIndex = answers.length;
    const current =
      nextIndex < QUESTIONS_PER_DAY ? toPublicQuestion(byId.get(challenge.questionIds[nextIndex])!, nextIndex) : null;
    return {
      date,
      challengeNumber: challengeNumber(date),
      totalQuestions: QUESTIONS_PER_DAY,
      maxScore: MAX_DAILY_SCORE,
      shots,
      current,
      complete: nextIndex >= QUESTIONS_PER_DAY,
      totalScore: shots.reduce((s, x) => s + x.points, 0),
      resetsAt: nextResetAt(now).toISOString(),
      inGrace,
      scoringVersion: attempt?.scoringVersion ?? challenge.scoringVersion,
    };
  }

  async getDailyState(player: Player): Promise<DailyState> {
    const now = this.clock();
    const { date, inGrace } = await this.activeDate(player, now);
    return this.buildState(player, date, inGrace, now);
  }

  async submitAnswer(player: Player, input: { date: unknown; index: unknown; answer: unknown }): Promise<SubmitResponse> {
    const now = this.clock();
    if (!isDateString(input.date)) throw new GameError('invalid_input', 'Invalid challenge date.');
    if (typeof input.index !== 'number' || !Number.isInteger(input.index) || input.index < 0 || input.index >= QUESTIONS_PER_DAY) {
      throw new GameError('invalid_input', 'Invalid question number.');
    }
    if (!isValidAnswer(input.answer)) throw new GameError('invalid_input', 'Please enter a valid number.');
    const date = input.date;
    const index = input.index;
    const answer = input.answer;

    if (this.repo.checkRateLimit) {
      const allowed = await this.repo.checkRateLimit(player.userId, 'submit', 30, 60);
      if (!allowed) throw new GameError('rate_limited', 'Too many submissions. Take a breath and try again.', 429);
    }

    const active = await this.activeDate(player, now);
    if (date !== active.date) {
      throw new GameError('challenge_closed', 'This challenge has closed. A new ORBIA is ready.', 409);
    }

    const challenge = await this.ensureChallenge(date);
    const existing = await this.repo.getAttempt(player.userId, date);
    const scoringVersion = existing?.scoringVersion ?? challenge.scoringVersion;
    const [question] = await this.repo.getQuestions([challenge.questionIds[index]]);
    if (!question) throw new GameError('internal', 'Question missing.', 500);

    const outcome = scoreAnswer(question, answer, scoringVersion);
    const stored = await this.repo.recordAnswer({
      userId: player.userId,
      date,
      scoringVersion,
      index,
      questionId: question.id,
      answer,
      result: outcome.result,
      points: outcome.points,
      error: outcome.error,
    });
    if (stored.status === 'out_of_order' || !stored.answer) {
      throw new GameError('out_of_order', 'That question is not available yet.', 409);
    }
    const state = await this.buildState(player, date, active.inGrace, now);
    return { shot: toShot(stored.answer, question), duplicate: stored.status === 'duplicate', state };
  }

  async getResults(player: Player, dateInput?: unknown): Promise<ResultsSummary> {
    const now = this.clock();
    const date = dateInput === undefined || dateInput === null ? (await this.activeDate(player, now)).date : dateInput;
    if (!isDateString(date)) throw new GameError('invalid_input', 'Invalid date.');
    const attempt = await this.repo.getAttempt(player.userId, date);
    if (!attempt || !attempt.completedAt) throw new GameError('not_complete', 'Finish all 7 shots to see your results.', 404);
    const state = await this.buildState(player, date, false, now);
    const counts = emptyCounts();
    for (const s of state.shots) counts[s.result]++;
    const comparison = buildComparison(await this.repo.countScores(date, attempt.totalScore));
    return {
      date,
      challengeNumber: challengeNumber(date),
      totalScore: attempt.totalScore,
      maxScore: MAX_DAILY_SCORE,
      shots: state.shots,
      counts,
      comparison,
      completedAt: attempt.completedAt,
      scoringVersion: attempt.scoringVersion,
    };
  }

  async getLeaderboard(player: Player | null, dateInput?: unknown, limitInput?: unknown): Promise<Leaderboard> {
    const now = this.clock();
    const date = dateInput === undefined || dateInput === null ? utcDate(now) : dateInput;
    if (!isDateString(date) || date > utcDate(now)) throw new GameError('invalid_input', 'Invalid date.');
    const limit = typeof limitInput === 'number' && Number.isInteger(limitInput) ? Math.min(Math.max(limitInput, 1), 100) : 50;
    const rows = rankRows(await this.repo.topScores(date, limit));
    const entries = rows.map((r) => ({
      rank: r.rank,
      displayName: r.displayName ?? anonymousLabel(r.userId, r.isGuest),
      score: r.score,
      isGuest: r.isGuest,
      isMe: player?.userId === r.userId,
    }));
    let me: Leaderboard['me'] = null;
    let totalPlayers = 0;
    if (player) {
      const attempt = await this.repo.getAttempt(player.userId, date);
      if (attempt?.completedAt) {
        const cmp = buildComparison(await this.repo.countScores(date, attempt.totalScore));
        totalPlayers = cmp.totalPlayers;
        const name = await this.repo.getDisplayName(player.userId);
        me = {
          rank: cmp.rank ?? 1,
          displayName: name ?? anonymousLabel(player.userId, player.isGuest),
          score: attempt.totalScore,
          isGuest: player.isGuest,
          isMe: true,
          percentile: cmp.percentile,
        };
      }
    }
    if (!me) totalPlayers = (await this.repo.countScores(date, -1)).total;
    return { date, challengeNumber: challengeNumber(date), entries, totalPlayers, me };
  }

  async getProfile(player: Player): Promise<Profile> {
    const today = utcDate(this.clock());
    const stats: PlayerStats = (await this.repo.getStats(player.userId)) ?? {
      userId: player.userId,
      currentStreak: 0,
      longestStreak: 0,
      lastCompletedDate: null,
      challengesCompleted: 0,
      totalPoints: 0,
      bestScore: 0,
      shots: 0,
      counts: emptyCounts(),
    };
    const attempts = await this.repo.listCompletedAttempts(player.userId, 30);
    const answers = attempts.length ? await this.repo.getAnswersForAttempts(attempts.map((a) => a.id)) : [];
    const history: HistoryEntry[] = attempts.map((a) => ({
      date: a.date,
      challengeNumber: challengeNumber(a.date),
      score: a.totalScore,
      results: answers
        .filter((x) => x.attemptId === a.id)
        .sort((x, y) => x.index - y.index)
        .map((x) => x.result),
    }));
    const displayName = await this.repo.getDisplayName(player.userId);
    const hits = stats.shots - stats.counts.completely_wrong;
    const pointsFromShots =
      stats.counts.bullseye * 1000 + stats.counts.extremely_close * 750 + stats.counts.close * 500 + stats.counts.far_away * 250;
    return {
      userId: player.userId,
      displayName,
      label: displayName ?? anonymousLabel(player.userId, player.isGuest),
      isGuest: player.isGuest,
      stats: {
        ...stats,
        effectiveStreak: effectiveStreak(
          { current: stats.currentStreak, longest: stats.longestStreak, lastCompletedDate: stats.lastCompletedDate },
          today,
        ),
        averagePoints: stats.shots ? Math.round(pointsFromShots / stats.shots) : 0,
        hitRate: stats.shots ? hits / stats.shots : 0,
      },
      history,
    };
  }

  async setDisplayName(player: Player, name: unknown): Promise<Profile> {
    if (player.isGuest) throw new GameError('unauthorized', 'Create an account to choose a display name.', 403);
    const v = validateDisplayName(name);
    if (!v.ok) throw new GameError('invalid_input', v.error);
    if (this.repo.checkRateLimit) {
      const allowed = await this.repo.checkRateLimit(player.userId, 'name', 5, 3600);
      if (!allowed) throw new GameError('rate_limited', 'Too many name changes. Try again later.', 429);
    }
    const res = await this.repo.setDisplayName(player.userId, v.value);
    if (res === 'taken') throw new GameError('name_taken', 'That name is already taken.', 409);
    return this.getProfile(player);
  }
}
