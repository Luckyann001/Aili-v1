-- Row-level security and invite codes (V1 part 5): run with `supabase test db` against the LOCAL stack.
-- Accounts come only through the server (join_with_invite, service role); each learner sees and changes
-- only their own rows; an account without a redeemed invite can store nothing; codes are single-use
-- and never readable by learners.
begin;
select plan(14);

insert into auth.users (id, email, aud, role, instance_id) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('33333333-3333-3333-3333-333333333333', 'c@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into public.invite_codes (code, uses_left) values ('BETA-ONE', 1), ('BETA-TWO', 1);

-- The server joins A and B (as the service role); the used-up code fails for C.
select ok(public.join_with_invite('11111111-1111-1111-1111-111111111111', 'beta-one'), 'the server joins A with a code (case does not matter)');
select ok(public.join_with_invite('22222222-2222-2222-2222-222222222222', 'BETA-TWO'), 'the server joins B');
select ok(not public.join_with_invite('33333333-3333-3333-3333-333333333333', 'BETA-ONE'), 'a used-up code does not join C');

-- Learner A.
set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is((select count(*) from public.profiles)::int, 1, 'A sees their own profile only');
select throws_ok($$ select * from public.invite_codes $$, '42501', null, 'A cannot read invite codes');
select throws_ok($$ select public.join_with_invite('11111111-1111-1111-1111-111111111111', 'X') $$, '42501', null, 'A cannot call the server''s join step');
insert into public.learner_evidence (source, concept, data) values ('observed', 'ctl.proportional', '{"correct": true}');
insert into public.method_decisions (lesson, unit, concept, method, rule, why, played) values ('drone-pid', 'p', 'ctl.proportional', 'predict-observe-explain', 'default', 'Some basis to predict from.', 'predict-observe-explain');
select is((select count(*) from public.learner_evidence)::int, 1, 'A sees their evidence');
select throws_ok($$ insert into public.learner_evidence (user_id, source, data) values ('22222222-2222-2222-2222-222222222222', 'said', '{}') $$, '42501', null, 'A cannot write evidence as B');

-- Learner B cannot see or change A's rows.
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select is((select count(*) from public.learner_evidence)::int, 0, 'B cannot see A''s evidence');
select is((select count(*) from public.method_decisions)::int, 0, 'B cannot see A''s decisions');
update public.learner_evidence set data = '{"tampered": true}';
delete from public.method_decisions;

-- C has an account but no redeemed invite: nothing can be stored.
set local request.jwt.claims = '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}';
select throws_ok($$ insert into public.learner_evidence (source, data) values ('said', '{}') $$, '42501', null, 'an account without an invite stores nothing');

-- Back as A: nothing B did touched A's rows; A can correct and delete their own.
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is((select data from public.learner_evidence limit 1), '{"correct": true}'::jsonb, 'B could not change A''s evidence');
update public.learner_evidence set data = '{"correct": false}';
select is((select data from public.learner_evidence limit 1), '{"correct": false}'::jsonb, 'A can correct their own evidence');
delete from public.method_decisions;
select is((select count(*) from public.method_decisions)::int, 0, 'A can delete their own decisions');

select * from finish();
rollback;
