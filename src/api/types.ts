import type { DailyState, Leaderboard, Profile, ResultsSummary, SubmitResponse } from '@core/types.ts';

export type ApiErrorCode =
  | 'invalid_input'
  | 'challenge_closed'
  | 'out_of_order'
  | 'not_found'
  | 'not_complete'
  | 'rate_limited'
  | 'name_taken'
  | 'unauthorized'
  | 'network'
  | 'internal';

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface GameApi {
  mode: 'supabase' | 'local';
  getState(): Promise<DailyState>;
  submit(date: string, index: number, answer: number): Promise<SubmitResponse>;
  getResults(date?: string): Promise<ResultsSummary>;
  getLeaderboard(date?: string, limit?: number): Promise<Leaderboard>;
  getProfile(): Promise<Profile>;
  setName(name: string): Promise<Profile>;
}
