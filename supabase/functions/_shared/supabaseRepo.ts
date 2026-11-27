// Supabase/PostgREST implementation of the ORBIA repository contract.
// Runs inside the Edge Function with the service-role key.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4';
import { addDays } from './core/dates.ts';
import { emptyCounts } from './core/scoring.ts';
import type { RecordAnswerInput, RecordAnswerOutcome, Repo, ScoreRow } from './core/service.ts';
import type { AnswerRecord, AttemptRecord, ChallengeRecord, PlayerStats, Question, ResultCategory } from './core/types.ts';

type Row = Record<string, unknown>;

const QUESTION_CACHE_MS = 5 * 60_000;
let questionCache: { at: number; byId: Map<string, Question> } | null = null;

function mapQuestion(r: Row): Question {
  return {
    id: r.id as string,
    text: r.text as string,
    answer: Number(r.answer),
    unit: (r.unit as string) ?? '',
    category: r.category as Question['category'],
    difficulty: Number(r.difficulty) as Question['difficulty'],
    reference: (r.reference as string | null) ?? undefined,
    source: r.source as string,
    scale: r.scale === null || r.scale === undefined ? undefined : Number(r.scale),
    decimals: Number(r.decimals ?? 0),
    active: Boolean(r.active),
  };
}

function mapChallenge(r: Row): ChallengeRecord {
  return {
    date: r.challenge_date as string,
    questionIds: r.question_ids as string[],
    scoringVersion: r.scoring_version as string,
    publishedAt: r.published_at as string,
  };
}

function mapAttempt(r: Row): AttemptRecord {
  return {
    id: r.id as string,
    userId: r.user_id as string,
    date: r.challenge_date as string,
    startedAt: r.started_at as string,
    completedAt: (r.completed_at as string | null) ?? null,
    answeredCount: Number(r.answered_count),
    totalScore: Number(r.total_score),
    scoringVersion: r.scoring_version as string,
  };
}

function mapAnswer(r: Row): AnswerRecord {
  return {
    attemptId: r.attempt_id as string,
    index: Number(r.question_index),
    questionId: r.question_id as string,
    answer: Number(r.answer),
    result: r.result as ResultCategory,
    points: Number(r.points),
    error: Number(r.error),
    scoringVersion: r.scoring_version as string,
    createdAt: r.created_at as string,
  };
}

function check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error) throw new Error(`database: ${res.error.message}`);
  return res.data;
}

export class SupabaseRepo implements Repo {
  constructor(private db: SupabaseClient) {}

  private async questionMap(): Promise<Map<string, Question>> {
    if (questionCache && Date.now() - questionCache.at < QUESTION_CACHE_MS) return questionCache.byId;
    const rows = check(await this.db.from('questions').select('*')) as Row[];
    questionCache = { at: Date.now(), byId: new Map(rows.map((r) => [r.id as string, mapQuestion(r)])) };
    return questionCache.byId;
  }

  async getChallenge(date: string) {
    const r = check(await this.db.from('daily_challenges').select('*').eq('challenge_date', date).maybeSingle()) as Row | null;
    return r ? mapChallenge(r) : null;
  }

  async insertChallengeIfAbsent(rec: ChallengeRecord) {
    check(
      await this.db.from('daily_challenges').upsert(
        { challenge_date: rec.date, question_ids: rec.questionIds, scoring_version: rec.scoringVersion },
        { onConflict: 'challenge_date', ignoreDuplicates: true },
      ),
    );
    const stored = await this.getChallenge(rec.date);
    if (!stored) throw new Error('challenge publication failed');
    return stored;
  }

  async getRecentUsage(date: string, days: number) {
    const rows = check(
      await this.db
        .from('daily_challenges')
        .select('challenge_date, question_ids')
        .gte('challenge_date', addDays(date, -days))
        .lt('challenge_date', date),
    ) as Row[];
    const out: Record<string, string> = {};
    for (const r of rows) {
      const d = r.challenge_date as string;
      for (const id of r.question_ids as string[]) if (!out[id] || out[id] < d) out[id] = d;
    }
    return out;
  }

  async listActiveQuestions() {
    return [...(await this.questionMap()).values()].filter((q) => q.active);
  }

  async getQuestions(ids: string[]) {
    let map = await this.questionMap();
    if (ids.some((id) => !map.has(id))) {
      questionCache = null;
      map = await this.questionMap();
    }
    return ids.map((id) => map.get(id)).filter((q): q is Question => !!q);
  }

  async getAttempt(userId: string, date: string) {
    const r = check(await this.db.from('attempts').select('*').eq('user_id', userId).eq('challenge_date', date).maybeSingle()) as Row | null;
    return r ? mapAttempt(r) : null;
  }

  async getAnswers(attemptId: string) {
    const rows = check(await this.db.from('attempt_answers').select('*').eq('attempt_id', attemptId).order('question_index')) as Row[];
    return rows.map(mapAnswer);
  }

  async recordAnswer(input: RecordAnswerInput): Promise<RecordAnswerOutcome> {
    const res = check(
      await this.db.rpc('record_answer', {
        p_user_id: input.userId,
        p_date: input.date,
        p_scoring_version: input.scoringVersion,
        p_index: input.index,
        p_question_id: input.questionId,
        p_answer: input.answer,
        p_result: input.result,
        p_points: input.points,
        p_error: input.error,
      }),
    ) as { status: RecordAnswerOutcome['status']; attempt: Row; answer: Row | null };
    return { status: res.status, attempt: mapAttempt(res.attempt), answer: res.answer ? mapAnswer(res.answer) : null };
  }

  async getStats(userId: string): Promise<PlayerStats | null> {
    const r = check(await this.db.from('player_stats').select('*').eq('user_id', userId).maybeSingle()) as Row | null;
    if (!r) return null;
    const counts = emptyCounts();
    for (const k of Object.keys(counts) as ResultCategory[]) counts[k] = Number(r[k] ?? 0);
    return {
      userId,
      currentStreak: Number(r.current_streak),
      longestStreak: Number(r.longest_streak),
      lastCompletedDate: (r.last_completed_date as string | null) ?? null,
      challengesCompleted: Number(r.challenges_completed),
      totalPoints: Number(r.total_points),
      bestScore: Number(r.best_score),
      shots: Number(r.shots),
      counts,
    };
  }

  async countScores(date: string, score: number) {
    const rows = check(await this.db.rpc('count_scores', { p_date: date, p_score: score })) as Row[];
    const r = rows[0] ?? { higher: 0, lower: 0, total: 0 };
    return { higher: Number(r.higher), lower: Number(r.lower), total: Number(r.total) };
  }

  async topScores(date: string, limit: number): Promise<ScoreRow[]> {
    const rows = check(
      await this.db
        .from('leaderboard_rows')
        .select('user_id, total_score, completed_at, display_name, is_guest')
        .eq('challenge_date', date)
        .order('total_score', { ascending: false })
        .order('completed_at', { ascending: true })
        .order('user_id', { ascending: true })
        .limit(limit),
    ) as Row[];
    return rows.map((r) => ({
      userId: r.user_id as string,
      score: Number(r.total_score),
      completedAt: r.completed_at as string,
      displayName: (r.display_name as string | null) ?? null,
      isGuest: Boolean(r.is_guest),
    }));
  }

  async getDisplayName(userId: string) {
    const r = check(await this.db.from('profiles').select('display_name').eq('user_id', userId).maybeSingle()) as Row | null;
    return (r?.display_name as string | null) ?? null;
  }

  async setDisplayName(userId: string, name: string) {
    const res = await this.db.from('profiles').update({ display_name: name, updated_at: new Date().toISOString() }).eq('user_id', userId);
    if (res.error) {
      if (res.error.code === '23505') return 'taken' as const;
      throw new Error(`database: ${res.error.message}`);
    }
    return 'ok' as const;
  }

  async listCompletedAttempts(userId: string, limit: number) {
    const rows = check(
      await this.db
        .from('attempts')
        .select('*')
        .eq('user_id', userId)
        .not('completed_at', 'is', null)
        .order('challenge_date', { ascending: false })
        .limit(limit),
    ) as Row[];
    return rows.map(mapAttempt);
  }

  async getAnswersForAttempts(ids: string[]) {
    if (ids.length === 0) return [];
    const rows = check(await this.db.from('attempt_answers').select('*').in('attempt_id', ids)) as Row[];
    return rows.map(mapAnswer);
  }

  async checkRateLimit(userId: string, bucket: string, limit: number, windowSeconds: number) {
    const ok = check(
      await this.db.rpc('hit_rate_limit', { p_user_id: userId, p_bucket: bucket, p_limit: limit, p_window_seconds: windowSeconds }),
    ) as boolean;
    return ok;
  }

  /** Keep the public profile row in sync with the auth user (guest flag). */
  async touchProfile(userId: string, isGuest: boolean) {
    check(await this.db.from('profiles').upsert({ user_id: userId, is_guest: isGuest }, { onConflict: 'user_id' }));
  }
}
