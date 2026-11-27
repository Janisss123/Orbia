// DEV/TEST ONLY — a stand-in for Supabase Auth + the orbia-api Edge Function.
//
// Lets the *backend-mode* frontend (supabase-js client, anonymous sign-in,
// functions.invoke, error mapping) be exercised end-to-end without a Supabase
// project. It runs the real GameService over the in-memory repository, so the
// game rules are identical to production. Never deploy this.
//
//   npx vite-node dev/mock-backend.ts            # http://localhost:54399
//   VITE_SUPABASE_URL=http://localhost:54399 VITE_SUPABASE_ANON_KEY=mock npx vite
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { QUESTIONS } from '../content/questions.ts';
import { GameService, type Player } from '../supabase/functions/_shared/core/service.ts';
import { MemoryRepo } from '../supabase/functions/_shared/core/memoryRepo.ts';
import { GameError } from '../supabase/functions/_shared/core/types.ts';

const PORT = Number(process.env.MOCK_PORT ?? 54399);
const repo = new MemoryRepo(QUESTIONS);
const service = new GameService(repo);
const users = new Map<string, { id: string; isGuest: boolean; email: string | null }>();

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
function issue(userId: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: userId, exp, role: 'authenticated', aud: 'authenticated' })}.mock`;
}
function userFromToken(req: IncomingMessage) {
  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  try {
    const sub = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub as string;
    return users.get(sub) ?? null;
  } catch {
    return null;
  }
}
function authUser(u: { id: string; isGuest: boolean; email: string | null }) {
  const now = new Date().toISOString();
  return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email ?? '', is_anonymous: u.isGuest, app_metadata: {}, user_metadata: {}, created_at: now, updated_at: now };
}
function session(u: { id: string; isGuest: boolean; email: string | null }) {
  return { access_token: issue(u.id), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `r-${u.id}`, user: authUser(u) };
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
};
function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...cors });
  res.end(JSON.stringify(body));
}
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let s = '';
  for await (const c of req) s += c;
  try {
    return s ? JSON.parse(s) : {};
  } catch {
    return {};
  }
}

/** Test helper: create a guest and play a full run with a given accuracy. */
async function simulatePlayer(offsetFactor: number) {
  const u = { id: randomUUID(), isGuest: true, email: null };
  users.set(u.id, u);
  repo.setGuest(u.id, true);
  const p: Player = { userId: u.id, isGuest: true };
  for (let i = 0; i < 7; i++) {
    const s = await service.getDailyState(p);
    const q = QUESTIONS.find((x) => x.id === s.current!.id)!;
    const scale = q.scale ?? (Math.abs(q.answer) || 1);
    await service.submitAnswer(p, { date: s.date, index: i, answer: q.answer + scale * offsetFactor * (i % 2 ? 1 : -1) });
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  try {
    if (url.pathname === '/auth/v1/signup' && req.method === 'POST') {
      const u = { id: randomUUID(), isGuest: true, email: null };
      users.set(u.id, u);
      repo.setGuest(u.id, true);
      return send(res, 200, session(u));
    }
    if (url.pathname === '/auth/v1/user') {
      const u = userFromToken(req);
      return u ? send(res, 200, authUser(u)) : send(res, 401, { msg: 'invalid token' });
    }
    if (url.pathname === '/auth/v1/logout') return send(res, 204, {});
    if (url.pathname === '/__seed' && req.method === 'POST') {
      const { offsets } = (await readBody(req)) as { offsets: number[] };
      for (const o of offsets) await simulatePlayer(o);
      return send(res, 200, { ok: true, players: offsets.length });
    }
    if (url.pathname === '/functions/v1/orbia-api' && req.method === 'POST') {
      const body = await readBody(req);
      const u = userFromToken(req);
      const player: Player | null = u ? { userId: u.id, isGuest: u.isGuest } : null;
      if (body.action === 'leaderboard') return send(res, 200, await service.getLeaderboard(player, body.date, body.limit));
      if (!player) return send(res, 401, { error: 'unauthorized', message: 'Sign in first.' });
      switch (body.action) {
        case 'state':
          return send(res, 200, await service.getDailyState(player));
        case 'submit':
          return send(res, 200, await service.submitAnswer(player, { date: body.date, index: body.index, answer: body.answer }));
        case 'results':
          return send(res, 200, await service.getResults(player, body.date));
        case 'profile':
          return send(res, 200, await service.getProfile(player));
        case 'set_name':
          return send(res, 200, await service.setDisplayName(player, body.name));
        default:
          return send(res, 400, { error: 'invalid_input', message: 'Unknown action.' });
      }
    }
    return send(res, 404, { error: 'not_found' });
  } catch (e) {
    if (e instanceof GameError) return send(res, e.status, { error: e.code, message: e.message });
    console.error(e);
    return send(res, 500, { error: 'internal', message: 'Something went wrong.' });
  }
}).listen(PORT, () => console.log(`ORBIA mock backend on http://localhost:${PORT}`));
