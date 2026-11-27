// ORBIA API — the only component allowed to write game data.
//
// POST /functions/v1/orbia-api   { "action": "...", ...params }
//   state        → today's challenge state for the caller (next question only)
//   submit       → { date, index, answer } — scored here, never trusted from the client
//   results      → { date? } completed-run summary with real global comparison
//   leaderboard  → { date?, limit? } (auth optional)
//   profile      → caller's stats & history
//   set_name     → { name } registered players only
//   publish      → scheduled job (header x-orbia-cron-secret) pre-publishes today + tomorrow
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { GameService, type Player } from '../_shared/core/service.ts';
import { GameError } from '../_shared/core/types.ts';
import { addDays, utcDate } from '../_shared/core/dates.ts';
import { SupabaseRepo } from '../_shared/supabaseRepo.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('ORBIA_CRON_SECRET') ?? '';
const ALLOWED_ORIGINS = (Deno.env.get('ORBIA_ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const repo = new SupabaseRepo(admin);
const service = new GameService(repo);

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = ALLOWED_ORIGINS.length === 0 ? '*' : origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, origin: string | null, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin), ...extra },
  });
}

async function identify(req: Request): Promise<Player | null> {
  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null; // anon key / expired token → unauthenticated
  return { userId: data.user.id, isGuest: Boolean(data.user.is_anonymous) };
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, origin);

  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > 4096) return json({ error: 'invalid_input', message: 'Request too large.' }, 413, origin);
    body = text ? JSON.parse(text) : {};
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error();
  } catch {
    return json({ error: 'invalid_input', message: 'Invalid JSON body.' }, 400, origin);
  }

  try {
    const action = body.action;

    if (action === 'publish') {
      const secret = req.headers.get('x-orbia-cron-secret') ?? '';
      if (!CRON_SECRET || !timingSafeEqual(secret, CRON_SECRET)) return json({ error: 'unauthorized' }, 401, origin);
      const today = utcDate(new Date());
      await service.ensureChallenge(today);
      await service.ensureChallenge(addDays(today, 1));
      return json({ ok: true, published: [today, addDays(today, 1)] }, 200, origin);
    }

    const player = await identify(req);

    if (action === 'leaderboard') {
      const data = await service.getLeaderboard(player, body.date, body.limit);
      const cache = player ? 'private, max-age=15' : 'public, max-age=30, s-maxage=30';
      return json(data, 200, origin, { 'Cache-Control': cache });
    }

    if (!player) return json({ error: 'unauthorized', message: 'Sign in (or play as guest) first.' }, 401, origin);

    switch (action) {
      case 'state':
        return json(await service.getDailyState(player), 200, origin, { 'Cache-Control': 'no-store' });
      case 'submit':
        await repo.touchProfile(player.userId, player.isGuest);
        return json(await service.submitAnswer(player, { date: body.date, index: body.index, answer: body.answer }), 200, origin, {
          'Cache-Control': 'no-store',
        });
      case 'results':
        return json(await service.getResults(player, body.date), 200, origin, { 'Cache-Control': 'no-store' });
      case 'profile':
        await repo.touchProfile(player.userId, player.isGuest);
        return json(await service.getProfile(player), 200, origin, { 'Cache-Control': 'no-store' });
      case 'set_name':
        await repo.touchProfile(player.userId, player.isGuest);
        return json(await service.setDisplayName(player, body.name), 200, origin);
      default:
        return json({ error: 'invalid_input', message: 'Unknown action.' }, 400, origin);
    }
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.code, message: e.message }, e.status, origin);
    console.error(e);
    return json({ error: 'internal', message: 'Something went wrong. Please try again.' }, 500, origin);
  }
});
