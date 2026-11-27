import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, type GameApi } from './types';

const FUNCTION = 'orbia-api';

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

/** Talks to the server-authoritative `orbia-api` Edge Function. */
export function createSupabaseApi(client: SupabaseClient): GameApi {
  async function call<T>(body: Record<string, unknown>, retries = 2): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const { data, error } = await client.functions.invoke(FUNCTION, { body });
      if (!error) return data as T;
      const ctx = (error as { context?: unknown }).context;
      if (ctx instanceof Response) {
        let payload: { error?: string; message?: string } = {};
        try {
          payload = await ctx.clone().json();
        } catch {
          /* non-JSON */
        }
        if (ctx.status >= 500 && attempt < retries) {
          await sleep(500 * 2 ** attempt);
          continue;
        }
        throw new ApiError((payload.error as ApiError['code']) ?? 'internal', payload.message ?? 'Something went wrong.');
      }
      // network / relay failures — every ORBIA call is idempotent, so retrying is safe
      if (attempt < retries) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      throw new ApiError('network', 'Connection problem. Check your internet and try again.');
    }
  }

  return {
    mode: 'supabase',
    getState: () => call({ action: 'state' }),
    submit: (date, index, answer) => call({ action: 'submit', date, index, answer }, 3),
    getResults: (date) => call({ action: 'results', date }),
    getLeaderboard: (date, limit) => call({ action: 'leaderboard', date, limit }),
    getProfile: () => call({ action: 'profile' }),
    setName: (name) => call({ action: 'set_name', name }, 0),
  };
}
