-- AILI beta schema (V1 part 5, platform basics), Nov 5 2026. Local development first (Supabase's local
-- stack); applied to a cloud project only with Lucky's approval (CLAUDE.md).
--
-- Learner memory keeps what the learner SAID, what was OBSERVED and what Aili INFERRED apart, and each
-- learner can read, correct and delete their own rows and nobody else's (row-level security on every
-- table). Invite codes are never readable by learners: they are checked by redeem_invite(), which runs
-- with the owner's rights and returns only whether the code worked.

-- Invite codes for the beta (created by Lucky; learners cannot list or read them).
create table public.invite_codes (
  code text primary key check (code ~ '^[A-Z0-9-]{6,32}$'),
  note text,
  uses_left integer not null default 1 check (uses_left >= 0),
  created_at timestamptz not null default now()
);
alter table public.invite_codes enable row level security;
-- No policies: only the owner (and the service role) can touch this table.

-- One row per learner, created when they redeem an invite code.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  invite_code text not null references public.invite_codes (code),
  created_at timestamptz not null default now(),
  -- What the learner said (never inferred): their level and goal, when they give them.
  level text check (level in ('beginner', 'some_knowledge', 'experienced')),
  goal text check (goal in ('exam', 'build', 'curiosity'))
);
alter table public.profiles enable row level security;
create policy "profiles: read own" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Redeem an invite code for the signed-in user: true if it worked (one use is spent), false otherwise.
create function public.redeem_invite(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return false;
  end if;
  if exists (select 1 from public.profiles where id = v_user) then
    return true;
  end if;
  update public.invite_codes set uses_left = uses_left - 1 where code = upper(p_code) and uses_left > 0;
  if not found then
    return false;
  end if;
  insert into public.profiles (id, invite_code) values (v_user, upper(p_code));
  return true;
end;
$$;
revoke all on function public.redeem_invite(text) from public, anon;
grant execute on function public.redeem_invite(text) to authenticated;

-- A learning session (one visit), for "separate sessions" and "returning after days".
create table public.learning_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  started_at timestamptz not null default now()
);

-- The method selector's evidence, kept apart by source: said / observed / inferred.
create table public.learner_evidence (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in ('said', 'observed', 'inferred')),
  concept text,
  at timestamptz not null default now(),
  -- The record as the schema in @aili/schemas has it (Attempt, Said or Inferred), validated by the app.
  data jsonb not null
);
create index learner_evidence_user on public.learner_evidence (user_id, at);

-- Every decision the method selector made, with its outcome once known.
create table public.method_decisions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  lesson text not null,
  unit text not null,
  concept text not null,
  method text not null,
  rule text not null,
  why text not null,
  played text not null,
  outcome text check (outcome in ('correct', 'incorrect', 'unsure'))
);
create index method_decisions_user on public.method_decisions (user_id, at);

-- Where each learner is in each lesson.
create table public.lesson_progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lesson text not null,
  status text not null check (status in ('started', 'finished')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (user_id, lesson)
);

-- The short quizzes before and after a lesson (for "do they understand more?").
create table public.quiz_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lesson text not null,
  phase text not null check (phase in ('before', 'after')),
  answers jsonb not null,
  correct integer not null check (correct >= 0),
  total integer not null check (total > 0 and correct <= total),
  at timestamptz not null default now()
);

-- Spaced review: when each concept is next due for a retrieval question.
create table public.review_items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  concept text not null,
  due_on date not null,
  interval_days integer not null default 1 check (interval_days > 0),
  primary key (user_id, concept)
);

-- Row-level security: each learner reads, adds, corrects and deletes only their own rows.
do $$
declare
  t text;
begin
  foreach t in array array['learning_sessions', 'learner_evidence', 'method_decisions', 'lesson_progress', 'quiz_attempts', 'review_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%1$s: read own" on public.%1$I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: add own" on public.%1$I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: correct own" on public.%1$I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: delete own" on public.%1$I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

-- Learners never see the invite codes, and anonymous visitors see nothing at all.
revoke all on public.invite_codes from anon, authenticated;
