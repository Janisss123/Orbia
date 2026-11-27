// LOCAL MODE adapter — used only when no Supabase project is configured.
// It runs the exact same GameService and scoring as the server, but stores
// everything in this browser. There is no global leaderboard in local mode,
// and because answers ship with the bundle it is not cheat-proof; it exists
// for development and offline evaluation. Production builds with Supabase
// configured compile this module (and the question pool) out entirely.
import { QUESTIONS } from '@content/questions.ts';
import { MemoryRepo, emptyMemoryData, type MemoryData } from '@core/memoryRepo.ts';
import { GameService, type Player } from '@core/service.ts';
import { GameError } from '@core/types.ts';
import { ApiError, type GameApi } from './types';

const DATA_KEY = 'orbia.local.v1';

function load(): MemoryData {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw) return { ...emptyMemoryData(), ...JSON.parse(raw) };
  } catch {
    /* corrupt or unavailable storage → start fresh */
  }
  return emptyMemoryData();
}

function save(data: MemoryData) {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
  } catch {
    /* storage full or blocked; progress lives for this tab only */
  }
}

export function createLocalApi(playerId: string): GameApi {
  const repo = new MemoryRepo(QUESTIONS, load(), () => new Date(), save);
  repo.setGuest(playerId, true);
  const svc = new GameService(repo);
  const player: Player = { userId: playerId, isGuest: true };

  async function wrap<T>(fn: () => Promise<T>): Promise<T> {
    try {
      // structuredClone keeps callers from mutating repository state
      return structuredClone(await fn());
    } catch (e) {
      if (e instanceof GameError) throw new ApiError(e.code, e.message);
      throw new ApiError('internal', (e as Error).message);
    }
  }

  return {
    mode: 'local',
    getState: () => wrap(() => svc.getDailyState(player)),
    submit: (date, index, answer) => wrap(() => svc.submitAnswer(player, { date, index, answer })),
    getResults: (date) => wrap(() => svc.getResults(player, date)),
    getLeaderboard: (date, limit) => wrap(() => svc.getLeaderboard(player, date, limit)),
    getProfile: () => wrap(() => svc.getProfile(player)),
    setName: () => Promise.reject(new ApiError('unauthorized', 'Accounts are available in the online version of ORBIA.')),
  };
}
