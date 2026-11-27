// Shared domain types for ORBIA. This folder is imported by the Supabase Edge
// Function (Deno) and by the web client, so it must stay dependency-free and
// use explicit `.ts` import specifiers.

export const QUESTION_CATEGORIES = [
  'geography',
  'general',
  'history',
  'science',
  'nature',
  'sports',
  'business',
  'entertainment',
] as const;
export type QuestionCategory = (typeof QUESTION_CATEGORIES)[number];

export const RESULT_CATEGORIES = [
  'bullseye',
  'extremely_close',
  'close',
  'far_away',
  'completely_wrong',
] as const;
export type ResultCategory = (typeof RESULT_CATEGORIES)[number];

export interface Question {
  /** Stable slug, e.g. "geo-001". Never reuse an id for a different fact. */
  id: string;
  text: string;
  /** The verified correct numerical answer. */
  answer: number;
  /** Unit shown next to the input, e.g. "m", "km²", "countries", "year". */
  unit: string;
  category: QuestionCategory;
  difficulty: 1 | 2 | 3;
  /** Reference date or year the fact is valid for (when it can change). */
  reference?: string;
  /** Human-readable verification source. */
  source: string;
  /**
   * Reference scale used to normalise the error: error = |guess − answer| / scale.
   * Defaults to |answer| (pure relative error). Set explicitly for years,
   * small counts and anything where relative error would be unfair.
   */
  scale?: number;
  /** Decimal places the answer is expressed in (0 for integers). */
  decimals: number;
  active: boolean;
}

/** The public part of a question — safe to send before an answer is submitted. */
export interface PublicQuestion {
  index: number;
  id: string;
  text: string;
  unit: string;
  category: QuestionCategory;
  decimals: number;
}

export interface ChallengeRecord {
  date: string; // YYYY-MM-DD (UTC)
  questionIds: string[];
  scoringVersion: string;
  publishedAt: string;
}

export interface AttemptRecord {
  id: string;
  userId: string;
  date: string;
  startedAt: string;
  completedAt: string | null;
  answeredCount: number;
  totalScore: number;
  scoringVersion: string;
}

export interface AnswerRecord {
  attemptId: string;
  index: number;
  questionId: string;
  answer: number;
  result: ResultCategory;
  points: number;
  error: number;
  scoringVersion: string;
  createdAt: string;
}

export interface PlayerStats {
  userId: string;
  currentStreak: number;
  longestStreak: number;
  lastCompletedDate: string | null;
  challengesCompleted: number;
  totalPoints: number;
  bestScore: number;
  shots: number;
  counts: Record<ResultCategory, number>;
}

/** What the client receives after an answer is scored. */
export interface ShotResult {
  index: number;
  questionId: string;
  text: string;
  unit: string;
  decimals: number;
  playerAnswer: number;
  correctAnswer: number;
  difference: number;
  result: ResultCategory;
  points: number;
  error: number;
  reference?: string;
  source: string;
}

export interface DailyState {
  date: string;
  challengeNumber: number;
  totalQuestions: number;
  maxScore: number;
  shots: ShotResult[];
  current: PublicQuestion | null;
  complete: boolean;
  totalScore: number;
  resetsAt: string;
  /** True when this is yesterday's challenge being finished inside the grace window. */
  inGrace: boolean;
  scoringVersion: string;
}

export interface SubmitResponse {
  shot: ShotResult;
  duplicate: boolean;
  state: DailyState;
}

export interface Comparison {
  rank: number | null;
  totalPlayers: number;
  outperformed: number;
  /** Null when there is not enough data to report an honest percentile. */
  percentile: number | null;
}

export interface ResultsSummary {
  date: string;
  challengeNumber: number;
  totalScore: number;
  maxScore: number;
  shots: ShotResult[];
  counts: Record<ResultCategory, number>;
  comparison: Comparison;
  completedAt: string | null;
  scoringVersion: string;
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  score: number;
  isGuest: boolean;
  isMe: boolean;
}

export interface Leaderboard {
  date: string;
  challengeNumber: number;
  entries: LeaderboardEntry[];
  totalPlayers: number;
  me: (LeaderboardEntry & { percentile: number | null }) | null;
}

export interface HistoryEntry {
  date: string;
  challengeNumber: number;
  score: number;
  results: ResultCategory[];
}

export interface Profile {
  userId: string;
  displayName: string | null;
  label: string;
  isGuest: boolean;
  stats: PlayerStats & { effectiveStreak: number; averagePoints: number; hitRate: number };
  history: HistoryEntry[];
}

export class GameError extends Error {
  constructor(
    public code:
      | 'invalid_input'
      | 'challenge_closed'
      | 'out_of_order'
      | 'not_found'
      | 'not_complete'
      | 'rate_limited'
      | 'name_taken'
      | 'unauthorized'
      | 'internal',
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
