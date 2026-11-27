-- ORBIA core schema.
-- All writes happen through the `orbia-api` Edge Function using the service
-- role. Browser clients (anon / authenticated roles) can only read their own
-- rows; questions, answers keys and published challenges are never exposed.

-- ───────────────────────────── Questions ─────────────────────────────
create table if not exists public.questions (
  id          text primary key check (id ~ '^[a-z]{3}-[0-9]{3}$'),
  text        text not null check (char_length(text) between 10 and 300),
  answer      numeric not null,
  unit        text not null default '',
  category    text not null check (category in ('geography','general','history','science','nature','sports','business','entertainment')),
  difficulty  smallint not null check (difficulty between 1 and 3),
  reference   text,
  source      text not null,
  scale       numeric check (scale is null or scale > 0),
  decimals    smallint not null default 0 check (decimals between 0 and 6),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- a zero answer must carry an explicit scale (never divide by zero)
  check (answer <> 0 or scale is not null)
);

-- ─────────────────────────── Daily challenges ──────────────────────────
create table if not exists public.daily_challenges (
  challenge_date  date primary key,
  question_ids    text[] not null check (cardinality(question_ids) = 7),
  scoring_version text not null,
  published_at    timestamptz not null default now()
);

-- Published challenges are immutable.
create or replace function public.prevent_challenge_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'daily challenges are immutable once published' using errcode = '42501';
end $$;

drop trigger if exists daily_challenges_immutable on public.daily_challenges;
create trigger daily_challenges_immutable
  before update or delete on public.daily_challenges
  for each row execute function public.prevent_challenge_mutation();

-- Every question in a challenge must exist and be unique.
create or replace function public.validate_challenge()
returns trigger language plpgsql as $$
begin
  if (select count(distinct x) from unnest(new.question_ids) x) <> 7 then
    raise exception 'a daily challenge needs 7 distinct questions';
  end if;
  if (select count(*) from public.questions q where q.id = any(new.question_ids)) <> 7 then
    raise exception 'daily challenge references unknown questions';
  end if;
  return new;
end $$;

drop trigger if exists daily_challenges_validate on public.daily_challenges;
create trigger daily_challenges_validate
  before insert on public.daily_challenges
  for each row execute function public.validate_challenge();

-- ─────────────────────────────── Profiles ──────────────────────────────
create table if not exists public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or (char_length(display_name) between 3 and 16 and display_name ~ '^[A-Za-z0-9 _.-]+$')),
  is_guest     boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists profiles_display_name_ci
  on public.profiles (lower(display_name)) where display_name is not null;

-- ─────────────────────────────── Attempts ──────────────────────────────
create table if not exists public.attempts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  challenge_date  date not null references public.daily_challenges(challenge_date),
  scoring_version text not null,
  answered_count  smallint not null default 0 check (answered_count between 0 and 7),
  total_score     integer not null default 0 check (total_score between 0 and 7000),
  started_at      timestamptz not null default now(),
  completed_at    timestamptz,
  unique (user_id, challenge_date),
  check ((completed_at is null) = (answered_count < 7))
);
create index if not exists attempts_leaderboard_idx
  on public.attempts (challenge_date, total_score desc, completed_at asc, user_id)
  where completed_at is not null;
create index if not exists attempts_user_idx on public.attempts (user_id, challenge_date desc);

create table if not exists public.attempt_answers (
  attempt_id      uuid not null references public.attempts(id) on delete cascade,
  question_index  smallint not null check (question_index between 0 and 6),
  question_id     text not null references public.questions(id),
  answer          numeric not null,
  result          text not null,
  points          integer not null,
  error           double precision not null check (error >= 0),
  scoring_version text not null,
  created_at      timestamptz not null default now(),
  primary key (attempt_id, question_index),
  check (
    (result = 'bullseye' and points = 1000 and error = 0) or
    (result = 'extremely_close' and points = 750) or
    (result = 'close' and points = 500) or
    (result = 'far_away' and points = 250) or
    (result = 'completely_wrong' and points = 0)
  )
);

-- ───────────────────────────── Player stats ────────────────────────────
create table if not exists public.player_stats (
  user_id              uuid primary key references auth.users(id) on delete cascade,
  current_streak       integer not null default 0 check (current_streak >= 0),
  longest_streak       integer not null default 0 check (longest_streak >= 0),
  last_completed_date  date,
  challenges_completed integer not null default 0,
  total_points         bigint  not null default 0,
  best_score           integer not null default 0,
  shots                integer not null default 0,
  bullseye             integer not null default 0,
  extremely_close      integer not null default 0,
  close                integer not null default 0,
  far_away             integer not null default 0,
  completely_wrong     integer not null default 0,
  updated_at           timestamptz not null default now()
);

-- ───────────────────────────── Rate limits ─────────────────────────────
create table if not exists public.rate_limits (
  user_id      uuid not null,
  bucket       text not null,
  window_start timestamptz not null default now(),
  hits         integer not null default 0,
  primary key (user_id, bucket)
);

-- ─────────────────────── Atomic answer recording ───────────────────────
-- Called only by the Edge Function (service role) after it has scored the
-- answer with the shared TypeScript scoring module. Locks the attempt row so
-- concurrent submissions serialise; enforces one answer per index, strict
-- ordering and the 7-question limit; updates stats and streak on completion.
create or replace function public.record_answer(
  p_user_id uuid,
  p_date date,
  p_scoring_version text,
  p_index integer,
  p_question_id text,
  p_answer numeric,
  p_result text,
  p_points integer,
  p_error double precision
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt  public.attempts%rowtype;
  v_answer   public.attempt_answers%rowtype;
  v_stats    public.player_stats%rowtype;
  v_streak   integer;
begin
  if not exists (
    select 1 from public.daily_challenges
    where challenge_date = p_date and question_ids[p_index + 1] = p_question_id
  ) then
    raise exception 'question % is not #% of challenge %', p_question_id, p_index, p_date using errcode = '22023';
  end if;

  insert into public.attempts (user_id, challenge_date, scoring_version)
  values (p_user_id, p_date, p_scoring_version)
  on conflict (user_id, challenge_date) do nothing;

  select * into v_attempt from public.attempts
  where user_id = p_user_id and challenge_date = p_date
  for update;

  if p_index < v_attempt.answered_count then
    select * into v_answer from public.attempt_answers
    where attempt_id = v_attempt.id and question_index = p_index;
    return jsonb_build_object('status', 'duplicate', 'attempt', to_jsonb(v_attempt), 'answer', to_jsonb(v_answer));
  end if;

  if p_index > v_attempt.answered_count or v_attempt.answered_count >= 7 then
    return jsonb_build_object('status', 'out_of_order', 'attempt', to_jsonb(v_attempt), 'answer', null);
  end if;

  insert into public.attempt_answers (attempt_id, question_index, question_id, answer, result, points, error, scoring_version)
  values (v_attempt.id, p_index, p_question_id, p_answer, p_result, p_points, p_error, v_attempt.scoring_version)
  returning * into v_answer;

  update public.attempts
  set answered_count = answered_count + 1,
      total_score    = total_score + p_points,
      completed_at   = case when answered_count + 1 = 7 then now() else null end
  where id = v_attempt.id
  returning * into v_attempt;

  insert into public.player_stats (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select * into v_stats from public.player_stats where user_id = p_user_id for update;

  update public.player_stats
  set shots            = shots + 1,
      bullseye         = bullseye + (p_result = 'bullseye')::int,
      extremely_close  = extremely_close + (p_result = 'extremely_close')::int,
      close            = close + (p_result = 'close')::int,
      far_away         = far_away + (p_result = 'far_away')::int,
      completely_wrong = completely_wrong + (p_result = 'completely_wrong')::int,
      updated_at       = now()
  where user_id = p_user_id;

  if v_attempt.completed_at is not null then
    -- Streak: +1 for consecutive UTC days, restart at 1 after a gap, no change for the same day.
    if v_stats.last_completed_date is null or v_stats.last_completed_date < p_date then
      v_streak := case when v_stats.last_completed_date = p_date - 1 then v_stats.current_streak + 1 else 1 end;
      update public.player_stats
      set current_streak      = v_streak,
          longest_streak      = greatest(longest_streak, v_streak),
          last_completed_date = p_date
      where user_id = p_user_id;
    end if;
    update public.player_stats
    set challenges_completed = challenges_completed + 1,
        total_points         = total_points + v_attempt.total_score,
        best_score           = greatest(best_score, v_attempt.total_score)
    where user_id = p_user_id;
  end if;

  return jsonb_build_object('status', 'inserted', 'attempt', to_jsonb(v_attempt), 'answer', to_jsonb(v_answer));
end $$;

-- Score distribution for one day (completed attempts only).
create or replace function public.count_scores(p_date date, p_score integer)
returns table (higher bigint, lower bigint, total bigint)
language sql stable security definer set search_path = public as $$
  select count(*) filter (where total_score > p_score),
         count(*) filter (where total_score < p_score),
         count(*)
  from public.attempts
  where challenge_date = p_date and completed_at is not null;
$$;

-- Fixed-window rate limiter. Returns true while the caller is within limits.
create or replace function public.hit_rate_limit(p_user_id uuid, p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_hits integer;
begin
  insert into public.rate_limits as r (user_id, bucket, window_start, hits)
  values (p_user_id, p_bucket, now(), 1)
  on conflict (user_id, bucket) do update
    set hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_limit;
end $$;

-- Leaderboard rows (service role only).
create or replace view public.leaderboard_rows
with (security_invoker = true) as
select a.challenge_date, a.user_id, a.total_score, a.completed_at, p.display_name, coalesce(p.is_guest, true) as is_guest
from public.attempts a
left join public.profiles p on p.user_id = a.user_id
where a.completed_at is not null;

-- ───────────────────────── Row-level security ──────────────────────────
alter table public.questions        enable row level security;
alter table public.daily_challenges enable row level security;
alter table public.profiles         enable row level security;
alter table public.attempts         enable row level security;
alter table public.attempt_answers  enable row level security;
alter table public.player_stats     enable row level security;
alter table public.rate_limits      enable row level security;

-- No client policies on questions / daily_challenges / rate_limits: deny all.
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select to authenticated using (auth.uid() = user_id);
drop policy if exists "own attempts" on public.attempts;
create policy "own attempts" on public.attempts for select to authenticated using (auth.uid() = user_id);
drop policy if exists "own answers" on public.attempt_answers;
create policy "own answers" on public.attempt_answers for select to authenticated
  using (exists (select 1 from public.attempts a where a.id = attempt_id and a.user_id = auth.uid()));
drop policy if exists "own stats" on public.player_stats;
create policy "own stats" on public.player_stats for select to authenticated using (auth.uid() = user_id);

-- Defence in depth: clients never write directly.
revoke all on public.questions, public.daily_challenges, public.rate_limits, public.leaderboard_rows from anon, authenticated;
revoke insert, update, delete, truncate on public.profiles, public.attempts, public.attempt_answers, public.player_stats from anon, authenticated;
revoke all on public.profiles, public.attempts, public.attempt_answers, public.player_stats from anon;
grant select on public.profiles, public.attempts, public.attempt_answers, public.player_stats to authenticated;

revoke all on function public.record_answer(uuid, date, text, integer, text, numeric, text, integer, double precision) from public, anon, authenticated;
revoke all on function public.count_scores(date, integer) from public, anon, authenticated;
revoke all on function public.hit_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.record_answer(uuid, date, text, integer, text, numeric, text, integer, double precision) to service_role;
grant execute on function public.count_scores(date, integer) to service_role;
grant execute on function public.hit_rate_limit(uuid, text, integer, integer) to service_role;
grant select on public.leaderboard_rows to service_role;
