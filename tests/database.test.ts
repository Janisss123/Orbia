import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { QUESTIONS } from '@content/questions.ts';
import { selectDailyQuestions } from '@core/selection.ts';
import { applyCompletion } from '@core/streak.ts';

// Minimal stand-in for the parts of Supabase the migrations rely on.
const SUPABASE_SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, is_anonymous boolean not null default false);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

const U1 = '00000000-0000-4000-8000-000000000001';
const U2 = '00000000-0000-4000-8000-000000000002';
const U3 = '00000000-0000-4000-8000-000000000003';
let db: PGlite;

async function asRole<T>(role: string, sub: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${sub ?? ''}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role;`);
  }
}

async function publish(date: string) {
  const ids = selectDailyQuestions(QUESTIONS, date);
  await db.query(`insert into public.daily_challenges (challenge_date, question_ids, scoring_version) values ($1, $2, 'v1')`, [date, ids]);
  return ids;
}

async function record(user: string, date: string, index: number, qid: string, result = 'bullseye', points = 1000, error = 0) {
  const r = await db.query<{ r: { status: string; attempt: { total_score: number; answered_count: number; completed_at: string | null } } }>(
    `select public.record_answer($1, $2, 'v1', $3, $4, 1, $5, $6, $7) as r`,
    [user, date, index, qid, result, points, error],
  );
  return r.rows[0].r;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_SHIM);
  const dir = join(process.cwd(), 'supabase/migrations');
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'));
  await db.query(`insert into auth.users (id, is_anonymous) values ($1, false), ($2, true), ($3, true)`, [U1, U2, U3]);
});

describe('database schema', () => {
  it('loads the full curated question pool', async () => {
    const r = await db.query<{ n: number }>(`select count(*)::int as n from public.questions`);
    expect(r.rows[0].n).toBe(QUESTIONS.length);
  });

  it('records answers atomically, idempotently and in order', async () => {
    const ids = await publish('2026-12-01');
    const first = await record(U1, '2026-12-01', 0, ids[0]);
    expect(first.status).toBe('inserted');
    expect(first.attempt.total_score).toBe(1000);
    const dup = await record(U1, '2026-12-01', 0, ids[0], 'completely_wrong', 0, 5);
    expect(dup.status).toBe('duplicate');
    expect(dup.attempt.total_score).toBe(1000);
    expect((await record(U1, '2026-12-01', 2, ids[2])).status).toBe('out_of_order');
    // wrong question for the index is rejected outright
    await expect(record(U1, '2026-12-01', 1, ids[3])).rejects.toThrow();
    for (let i = 1; i < 7; i++) await record(U1, '2026-12-01', i, ids[i]);
    const done = await record(U1, '2026-12-01', 6, ids[6]);
    expect(done.status).toBe('duplicate');
    expect(done.attempt.answered_count).toBe(7);
    expect(done.attempt.total_score).toBe(7000);
    expect(done.attempt.completed_at).not.toBeNull();
    const n = await db.query<{ n: number }>(`select count(*)::int n from public.attempt_answers a join public.attempts t on t.id = a.attempt_id where t.user_id = $1`, [U1]);
    expect(n.rows[0].n).toBe(7);
  });

  it('serialises concurrent duplicate submissions', async () => {
    const ids = (await db.query<{ q: string[] }>(`select question_ids q from public.daily_challenges where challenge_date = '2026-12-01'`)).rows[0].q;
    const results = await Promise.all([1, 2, 3, 4].map(() => record(U3, '2026-12-01', 0, ids[0])));
    expect(results.filter((r) => r.status === 'inserted')).toHaveLength(1);
    const t = await db.query<{ s: number }>(`select total_score s from public.attempts where user_id = $1`, [U3]);
    expect(t.rows[0].s).toBe(1000);
  });

  it('enforces score integrity constraints', async () => {
    const ids = (await db.query<{ q: string[] }>(`select question_ids q from public.daily_challenges where challenge_date = '2026-12-01'`)).rows[0].q;
    // points that do not match the category are rejected
    await expect(record(U2, '2026-12-01', 0, ids[0], 'bullseye', 750, 0)).rejects.toThrow();
    await expect(record(U2, '2026-12-01', 0, ids[0], 'close', 5000, 0.1)).rejects.toThrow();
    await expect(db.query(`update public.attempts set total_score = 9000 where user_id = $1`, [U1])).rejects.toThrow();
    await expect(
      db.query(`insert into public.attempts (user_id, challenge_date, scoring_version) values ($1, '2026-12-01', 'v1')`, [U1]),
    ).rejects.toThrow(); // one attempt per player per day
  });

  it('keeps published challenges immutable and valid', async () => {
    await expect(db.query(`update public.daily_challenges set scoring_version = 'v2'`)).rejects.toThrow(/immutable/);
    await expect(db.query(`delete from public.daily_challenges`)).rejects.toThrow(/immutable/);
    await expect(
      db.query(`insert into public.daily_challenges (challenge_date, question_ids, scoring_version) values ('2030-01-01', $1, 'v1')`, [
        ['geo-001', 'geo-001', 'geo-002', 'geo-003', 'geo-004', 'geo-005', 'geo-006'],
      ]),
    ).rejects.toThrow();
  });

  it('matches the TypeScript streak reference across gaps', async () => {
    const days = ['2026-12-02', '2026-12-03', '2026-12-05', '2026-12-06', '2026-12-07'];
    let ref = { current: 1, longest: 1, lastCompletedDate: '2026-12-01' as string | null };
    for (const d of days) {
      const ids = await publish(d);
      for (let i = 0; i < 7; i++) await record(U1, d, i, ids[i], 'close', 500, 0.1);
      ref = applyCompletion(ref, d);
    }
    const s = await db.query<{ current_streak: number; longest_streak: number; last_completed_date: string; challenges_completed: number; total_points: string; best_score: number; close: number; bullseye: number; shots: number }>(
      `select current_streak, longest_streak, to_char(last_completed_date, 'YYYY-MM-DD') last_completed_date, challenges_completed, total_points::text, best_score, close, bullseye, shots from public.player_stats where user_id = $1`,
      [U1],
    );
    expect(s.rows[0]).toMatchObject({
      current_streak: ref.current,
      longest_streak: ref.longest,
      last_completed_date: ref.lastCompletedDate,
      challenges_completed: 6,
      total_points: String(7000 + 5 * 3500),
      best_score: 7000,
      bullseye: 7,
      close: 35,
      shots: 42,
    });
    expect(ref).toEqual({ current: 3, longest: 3, lastCompletedDate: '2026-12-07' });
  });

  it('counts only completed attempts for the requested day', async () => {
    const r = await db.query<{ higher: number; lower: number; total: number }>(`select higher::int, lower::int, total::int from public.count_scores('2026-12-01', 1000)`);
    expect(r.rows[0]).toEqual({ higher: 1, lower: 0, total: 1 }); // U3 incomplete, excluded
  });

  it('rate-limits within a window', async () => {
    const hits: boolean[] = [];
    for (let i = 0; i < 4; i++) hits.push((await db.query<{ ok: boolean }>(`select public.hit_rate_limit($1, 't', 3, 60) ok`, [U1])).rows[0].ok);
    expect(hits).toEqual([true, true, true, false]);
  });
});

describe('row-level security', () => {
  it('hides questions, answer keys and challenges from clients', async () => {
    for (const role of ['anon', 'authenticated']) {
      await asRole(role, U1, async () => {
        await expect(db.query(`select * from public.questions`)).rejects.toThrow(/permission denied/);
        await expect(db.query(`select * from public.daily_challenges`)).rejects.toThrow(/permission denied/);
        await expect(db.query(`select * from public.leaderboard_rows`)).rejects.toThrow(/permission denied/);
      });
    }
  });

  it('lets players read only their own rows', async () => {
    await asRole('authenticated', U2, async () => {
      const a = await db.query(`select * from public.attempts`);
      expect(a.rows).toHaveLength(0); // U2 has no attempts; others are invisible
      const s = await db.query(`select * from public.player_stats`);
      expect(s.rows).toHaveLength(0);
    });
    await asRole('authenticated', U1, async () => {
      const a = await db.query<{ user_id: string }>(`select user_id from public.attempts`);
      expect(a.rows.length).toBeGreaterThan(0);
      expect(a.rows.every((r) => r.user_id === U1)).toBe(true);
      const ans = await db.query(`select * from public.attempt_answers`);
      expect(ans.rows.length).toBe(42);
    });
    await asRole('anon', null, async () => {
      await expect(db.query(`select * from public.attempts`)).rejects.toThrow(/permission denied/);
    });
  });

  it('prevents clients from writing scores or calling privileged functions', async () => {
    await asRole('authenticated', U2, async () => {
      await expect(db.query(`update public.attempts set total_score = 7000`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`insert into public.player_stats (user_id, best_score) values ($1, 7000)`, [U2])).rejects.toThrow(/permission denied/);
      await expect(db.query(`update public.profiles set display_name = 'Hacker'`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`select public.record_answer($1, '2026-12-01', 'v1', 0, 'geo-001', 1, 'bullseye', 1000, 0)`, [U2])).rejects.toThrow(/permission denied/);
      await expect(db.query(`select * from public.count_scores('2026-12-01', 0)`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`select public.hit_rate_limit($1, 'x', 1, 1)`, [U2])).rejects.toThrow(/permission denied/);
    });
  });

  it('lets the service role do its job', async () => {
    await asRole('service_role', null, async () => {
      const r = await db.query(`select * from public.leaderboard_rows where challenge_date = '2026-12-01'`);
      expect(r.rows).toHaveLength(1);
    });
  });
});
