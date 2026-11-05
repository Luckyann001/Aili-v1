-- Invite-only accounts (V1 part 5), Nov 5 2026. Public sign-up is off (supabase/config.toml): accounts
-- are created only by the server's /api/join, after it checks an invite code. Learner data needs a
-- redeemed invite as well as being one's own, so an account without a profile can store nothing.

-- Whether the signed-in user has redeemed an invite (has a profile).
create function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()));
$$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

-- The server's join step: spends one use of the code and creates the user's profile. True if it worked.
-- Only the service role (the server, after creating the account) may call it.
create function public.join_with_invite(p_user uuid, p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.invite_codes set uses_left = uses_left - 1 where code = upper(p_code) and uses_left > 0;
  if not found then
    return false;
  end if;
  insert into public.profiles (id, invite_code) values (p_user, upper(p_code));
  return true;
end;
$$;
revoke all on function public.join_with_invite(uuid, text) from public, anon, authenticated;
grant execute on function public.join_with_invite(uuid, text) to service_role;

-- Learners no longer redeem codes themselves (accounts come only through /api/join).
revoke execute on function public.redeem_invite(text) from authenticated;

-- Every learner-data policy now also needs membership.
do $$
declare
  t text;
begin
  foreach t in array array['learning_sessions', 'learner_evidence', 'method_decisions', 'lesson_progress', 'quiz_attempts', 'review_items'] loop
    execute format('drop policy "%1$s: read own" on public.%1$I', t);
    execute format('drop policy "%1$s: add own" on public.%1$I', t);
    execute format('drop policy "%1$s: correct own" on public.%1$I', t);
    execute format('drop policy "%1$s: delete own" on public.%1$I', t);
    execute format('create policy "%1$s: read own" on public.%1$I for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()))', t);
    execute format('create policy "%1$s: add own" on public.%1$I for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()))', t);
    execute format('create policy "%1$s: correct own" on public.%1$I for update to authenticated using (user_id = (select auth.uid()) and (select public.is_member())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: delete own" on public.%1$I for delete to authenticated using (user_id = (select auth.uid()) and (select public.is_member()))', t);
  end loop;
end;
$$;
