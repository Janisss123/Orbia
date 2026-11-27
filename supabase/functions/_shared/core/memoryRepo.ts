import { addDays } from './dates.ts';
import { QUESTIONS_PER_DAY, emptyCounts } from './scoring.ts';
import { applyCompletion } from './streak.ts';
import type { RecordAnswerInput, RecordAnswerOutcome, Repo, ScoreRow } from './service.ts';
import type { AnswerRecord, AttemptRecord, ChallengeRecord, PlayerStats, Question } from './types.ts';

export interface MemoryData {
  challenges: Record<string, ChallengeRecord>;
  attempts: Record<string, AttemptRecord>; // key: `${userId}|${date}`
  answers: Record<string, AnswerRecord[]>; // key: attemptId
  stats: Record<string, PlayerStats>;
  names: Record<string, string>;
  guests: Record<string, boolean>;
}

export function emptyMemoryData(): MemoryData {
  return { challenges: {}, attempts: {}, answers: {}, stats: {}, names: {}, guests: {} };
}

let idCounter = 0;
function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  idCounter++;
  return `mem-${Date.now().toString(36)}-${idCounter}`;
}

/**
 * In-memory implementation of the persistence contract. It is the reference
 * for the SQL `record_answer` function and powers ORBIA's local mode (with
 * `onChange` persisting to browser storage). JavaScript is single-threaded and
 * every mutating method completes synchronously, so each call is atomic.
 */
export class MemoryRepo implements Repo {
  constructor(
    private questions: Question[],
    public data: MemoryData = emptyMemoryData(),
    private clock: () => Date = () => new Date(),
    private onChange?: (data: MemoryData) => void,
  ) {}

  private save() {
    this.onChange?.(this.data);
  }

  async getChallenge(date: string) {
    return this.data.challenges[date] ?? null;
  }

  async insertChallengeIfAbsent(rec: ChallengeRecord) {
    if (!this.data.challenges[rec.date]) {
      this.data.challenges[rec.date] = { ...rec, questionIds: [...rec.questionIds] };
      this.save();
    }
    return this.data.challenges[rec.date];
  }

  async getRecentUsage(date: string, days: number) {
    const from = addDays(date, -days);
    const out: Record<string, string> = {};
    for (const c of Object.values(this.data.challenges)) {
      if (c.date >= from && c.date < date) {
        for (const id of c.questionIds) if (!out[id] || out[id] < c.date) out[id] = c.date;
      }
    }
    return out;
  }

  async listActiveQuestions() {
    return this.questions.filter((q) => q.active);
  }

  async getQuestions(ids: string[]) {
    const byId = new Map(this.questions.map((q) => [q.id, q]));
    return ids.map((id) => byId.get(id)).filter((q): q is Question => !!q);
  }

  async getAttempt(userId: string, date: string) {
    return this.data.attempts[`${userId}|${date}`] ?? null;
  }

  async getAnswers(attemptId: string) {
    return [...(this.data.answers[attemptId] ?? [])];
  }

  async recordAnswer(input: RecordAnswerInput): Promise<RecordAnswerOutcome> {
    const now = this.clock().toISOString();
    const key = `${input.userId}|${input.date}`;
    let attempt = this.data.attempts[key];
    if (!attempt) {
      attempt = {
        id: newId(),
        userId: input.userId,
        date: input.date,
        startedAt: now,
        completedAt: null,
        answeredCount: 0,
        totalScore: 0,
        scoringVersion: input.scoringVersion,
      };
      this.data.attempts[key] = attempt;
      this.data.answers[attempt.id] = [];
    }
    const list = this.data.answers[attempt.id];
    if (input.index < attempt.answeredCount) {
      return { status: 'duplicate', attempt: { ...attempt }, answer: list.find((a) => a.index === input.index) ?? null };
    }
    if (input.index > attempt.answeredCount || attempt.answeredCount >= QUESTIONS_PER_DAY) {
      return { status: 'out_of_order', attempt: { ...attempt }, answer: null };
    }
    const answer: AnswerRecord = {
      attemptId: attempt.id,
      index: input.index,
      questionId: input.questionId,
      answer: input.answer,
      result: input.result,
      points: input.points,
      error: input.error,
      scoringVersion: attempt.scoringVersion,
      createdAt: now,
    };
    list.push(answer);
    attempt.answeredCount += 1;
    attempt.totalScore += input.points;

    const stats = (this.data.stats[input.userId] ??= {
      userId: input.userId,
      currentStreak: 0,
      longestStreak: 0,
      lastCompletedDate: null,
      challengesCompleted: 0,
      totalPoints: 0,
      bestScore: 0,
      shots: 0,
      counts: emptyCounts(),
    });
    stats.shots += 1;
    stats.counts[input.result] += 1;

    if (attempt.answeredCount === QUESTIONS_PER_DAY) {
      attempt.completedAt = now;
      const streak = applyCompletion(
        { current: stats.currentStreak, longest: stats.longestStreak, lastCompletedDate: stats.lastCompletedDate },
        input.date,
      );
      stats.currentStreak = streak.current;
      stats.longestStreak = streak.longest;
      stats.lastCompletedDate = streak.lastCompletedDate;
      stats.challengesCompleted += 1;
      stats.totalPoints += attempt.totalScore;
      stats.bestScore = Math.max(stats.bestScore, attempt.totalScore);
    }
    this.save();
    return { status: 'inserted', attempt: { ...attempt }, answer };
  }

  async getStats(userId: string) {
    const s = this.data.stats[userId];
    return s ? { ...s, counts: { ...s.counts } } : null;
  }

  private completed(date: string) {
    return Object.values(this.data.attempts).filter((a) => a.date === date && a.completedAt);
  }

  async countScores(date: string, score: number) {
    let higher = 0;
    let lower = 0;
    const done = this.completed(date);
    for (const a of done) {
      if (a.totalScore > score) higher++;
      else if (a.totalScore < score) lower++;
    }
    return { higher, lower, total: done.length };
  }

  async topScores(date: string, limit: number): Promise<ScoreRow[]> {
    return this.completed(date)
      .map((a) => ({
        userId: a.userId,
        score: a.totalScore,
        completedAt: a.completedAt!,
        displayName: this.data.names[a.userId] ?? null,
        isGuest: this.data.guests[a.userId] ?? true,
      }))
      .sort((a, b) =>
        b.score - a.score || (a.completedAt < b.completedAt ? -1 : a.completedAt > b.completedAt ? 1 : a.userId < b.userId ? -1 : 1),
      )
      .slice(0, limit);
  }

  async getDisplayName(userId: string) {
    return this.data.names[userId] ?? null;
  }

  async setDisplayName(userId: string, name: string) {
    const lower = name.toLowerCase();
    const taken = Object.entries(this.data.names).some(([id, n]) => id !== userId && n.toLowerCase() === lower);
    if (taken) return 'taken' as const;
    this.data.names[userId] = name;
    this.save();
    return 'ok' as const;
  }

  async listCompletedAttempts(userId: string, limit: number) {
    return Object.values(this.data.attempts)
      .filter((a) => a.userId === userId && a.completedAt)
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, limit);
  }

  async getAnswersForAttempts(ids: string[]) {
    return ids.flatMap((id) => this.data.answers[id] ?? []);
  }

  /** Test/dev helper: mark whether a user is a guest (affects public labels). */
  setGuest(userId: string, isGuest: boolean) {
    this.data.guests[userId] = isGuest;
  }
}
