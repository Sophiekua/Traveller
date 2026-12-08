-- Run on a scratch Postgres 16: admin_stubs.sql, migrations/20261207110000_admin.sql, migrations/20261208020100_problem_reports.sql, then this file.
-- Travellers act as the "authenticated" role, so row level security and column grants are really tested.
\set ON_ERROR_STOP 1
grant usage on schema auth to authenticated; grant select, update on auth.cur to authenticated;
do $$ declare boss uuid; pal uuid; eve uuid; n int; j jsonb; rid bigint;
begin
  insert into auth.users(email, email_confirmed_at) values ('boss@example.com', now()) returning id into boss;
  insert into auth.users(email, email_confirmed_at) values ('pal@example.com', now()) returning id into pal;
  insert into auth.users(email, email_confirmed_at) values ('eve@example.com', now()) returning id into eve;
  insert into public.profiles values (boss, 'boss', 'Boss'), (pal, 'pal', 'Pal'), (eve, 'eve', 'Eve');
  insert into private.admins(email) values ('boss@example.com');
  create temp table ids(name text primary key, id uuid); insert into ids values ('boss', boss), ('pal', pal), ('eve', eve);
  grant select on ids to authenticated;
end $$;

set role authenticated;
do $$ declare pal uuid := (select id from ids where name = 'pal'); eve uuid := (select id from ids where name = 'eve'); n int; rid bigint;
begin
  -- 1. Signed out: no reports.
  update auth.cur set u = null;
  begin insert into public.problem_reports(kind, category, details) values ('site', 'bug', 'Map is blank'); raise exception 'signed-out insert'; exception when insufficient_privilege then null; end;

  -- 2. A traveller sends a place report and a site report; the reporter is always them, the status always new.
  update auth.cur set u = pal;
  insert into public.problem_reports(kind, category, details, place_id, place_name, page) values ('place', 'closed', '  Shut since May  ', 'p-1', 'Café Lune', '#options');
  insert into public.problem_reports(kind, category, details) values ('site', 'bug', 'Vote button does nothing');
  select count(*) into n from public.problem_reports where reporter = pal and status = 'new'; assert n = 2, 'pal has 2 new reports';
  assert (select details from public.problem_reports where place_id = 'p-1') = 'Shut since May', 'details are trimmed';

  -- 3. They can't set admin fields, pretend to be someone else, update or delete.
  begin insert into public.problem_reports(kind, category, details, status) values ('site', 'bug', 'Setting status', 'resolved'); raise exception 'status set'; exception when insufficient_privilege then null; end;
  begin insert into public.problem_reports(kind, category, details, reporter) values ('site', 'bug', 'Pretend to be eve', eve); raise exception 'reporter set'; exception when insufficient_privilege then null; end;
  begin update public.problem_reports set status = 'resolved'; raise exception 'update allowed'; exception when insufficient_privilege then null; end;
  begin delete from public.problem_reports; raise exception 'delete allowed'; exception when insufficient_privilege then null; end;

  -- 4. Bad reports are refused: wrong category for the kind, too short, a place on a site report.
  begin insert into public.problem_reports(kind, category, details) values ('site', 'closed', 'Wrong category'); raise exception 'bad category'; exception when check_violation then null; end;
  begin insert into public.problem_reports(kind, category, details) values ('site', 'bug', 'hi'); raise exception 'too short'; exception when check_violation then null; end;
  begin insert into public.problem_reports(kind, category, details, place_name) values ('site', 'bug', 'Has a place', 'Café'); raise exception 'place on site'; exception when check_violation then null; end;

  -- 5. Exact repeats are dropped, and at most 5 an hour.
  begin insert into public.problem_reports(kind, category, details) values ('site', 'bug', 'Vote button does nothing'); raise exception 'repeat allowed'; exception when raise_exception then assert sqlerrm like 'Already sent%', sqlerrm; end;
  insert into public.problem_reports(kind, category, details) values ('site', 'idea', 'Idea number 3'), ('site', 'idea', 'Idea number 4'), ('site', 'idea', 'Idea number 5');
  begin insert into public.problem_reports(kind, category, details) values ('site', 'idea', 'Idea number 6'); raise exception 'rate limit missed'; exception when raise_exception then assert sqlerrm like 'Too many%', sqlerrm; end;

  -- 6. Everyone sees only their own reports.
  update auth.cur set u = eve;
  select count(*) into n from public.problem_reports; assert n = 0, 'eve sees none of pal''s reports';
  insert into public.problem_reports(kind, category, details) values ('site', 'display', 'Text is tiny on my phone');
  select count(*) into n from public.problem_reports; assert n = 1, 'eve sees her own';

  -- 7. Non-admins can't use the admin functions.
  begin perform public.admin_reports('all'); raise exception 'admin_reports leaked'; exception when insufficient_privilege then null; end;
  begin perform public.admin_report_counts(); raise exception 'counts leaked'; exception when insufficient_privilege then null; end;
  select min(id) into rid from public.problem_reports;
  begin perform public.admin_set_report(rid, 'resolved'); raise exception 'set leaked'; exception when insufficient_privilege then null; end;
end $$;

do $$ declare boss uuid := (select id from ids where name = 'boss'); n int; j jsonb; rid bigint;
begin
  -- 8. Admins see every report with who sent it, filter by status, and move them along with a note.
  update auth.cur set u = boss;
  select count(*) into n from public.admin_reports('all'); assert n = 6, 'admin sees all 6, got ' || n;
  assert (select username from public.admin_reports('all') where place_id = 'p-1') = 'pal', 'shows who reported';
  select id into rid from public.admin_reports('all') where place_id = 'p-1';
  perform public.admin_set_report(rid, 'in_progress', ' Checking with the venue ');
  perform public.admin_set_report(rid, 'resolved');
  assert (select admin_note from public.admin_reports('resolved') where id = rid) = 'Checking with the venue', 'a null note keeps the old one';
  select count(*) into n from public.admin_reports('open'); assert n = 5, 'open leaves out resolved';
  select count(*) into n from public.admin_reports(null); assert n = 5, 'default is open';
  j := public.admin_report_counts(); assert j = '{"new": 5, "in_progress": 0, "resolved": 1}'::jsonb, 'counts ' || j;
  begin perform public.admin_set_report(rid, 'deleted'); raise exception 'bad status'; exception when check_violation then null; end;
  begin perform public.admin_set_report(-1, 'resolved'); raise exception 'missing report'; exception when raise_exception then assert sqlerrm like 'That report%', sqlerrm; end;
end $$;
reset role;
\echo 'problem_reports: all checks passed'
