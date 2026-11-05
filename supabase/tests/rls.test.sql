-- Row-level security and invite codes (V1 part 5): run with `supabase test db` against the LOCAL stack.
-- Two learners; each sees and changes only their own rows; invite codes are never readable; a code
-- works only while it has uses left.
begin;
select plan(13);

insert into auth.users (id, email, aud, role, instance_id) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into public.invite_codes (code, uses_left) values ('BETA-ONE', 1);

-- Learner A signs in and redeems the code.
set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select ok(public.redeem_invite('beta-one'), 'A redeems the invite code (case does not matter)');
select is((select count(*) from public.profiles)::int, 1, 'A sees their own profile');
select throws_ok($$ select * from public.invite_codes $$, '42501', null, 'A cannot read invite codes');
insert into public.learner_evidence (source, concept, data) values ('observed', 'ctl.proportional', '{"correct": true}');
insert into public.method_decisions (lesson, unit, concept, method, rule, why, played) values ('drone-pid', 'p', 'ctl.proportional', 'predict-observe-explain', 'default', 'Some basis to predict from.', 'predict-observe-explain');
select is((select count(*) from public.learner_evidence)::int, 1, 'A sees their evidence');
select throws_ok($$ insert into public.learner_evidence (user_id, source, data) values ('22222222-2222-2222-2222-222222222222', 'said', '{}') $$, '42501', null, 'A cannot write evidence as B');

-- Learner B: the code is used up, and A's rows are invisible.
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select ok(not public.redeem_invite('BETA-ONE'), 'B cannot redeem a used-up code');
select ok(not public.redeem_invite('NO-SUCH-CODE'), 'B cannot redeem an unknown code');
select is((select count(*) from public.profiles)::int, 0, 'B sees no profile (none of their own)');
select is((select count(*) from public.learner_evidence)::int, 0, 'B cannot see A''s evidence');
select is((select count(*) from public.method_decisions)::int, 0, 'B cannot see A''s decisions');
update public.learner_evidence set data = '{"tampered": true}';
delete from public.method_decisions;

-- Back as A: nothing B did touched A's rows; A can correct and delete their own.
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is((select data from public.learner_evidence limit 1), '{"correct": true}'::jsonb, 'B could not change A''s evidence');
update public.learner_evidence set data = '{"correct": false}';
select is((select data from public.learner_evidence limit 1), '{"correct": false}'::jsonb, 'A can correct their own evidence');
delete from public.method_decisions;
select is((select count(*) from public.method_decisions)::int, 0, 'A can delete their own decisions');

select * from finish();
rollback;
