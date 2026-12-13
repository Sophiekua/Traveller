-- Run on a scratch Postgres 16: admin_stubs.sql, migrations/20261207110000_admin.sql, then this file's stub line is applied below,
-- migrations/20261213000000_admin_edit_places.sql, then the rest of this file.
\set ON_ERROR_STOP 1
drop table public.places cascade;
create table public.places(id bigserial primary key, city_id text, name text, name_key text, kind text, lat float8, lon float8, added_by uuid, url text, cost text, note text, area text, vibes text[] not null default '{}', listed bool default false);
create table private.place_details(city_id text, name_key text, hours text not null default '', website text not null default '', primary key (city_id, name_key));
\i migrations/20261213000000_admin_edit_places.sql
\i migrations/20261213140000_admin_places_hours.sql
grant usage on schema auth to authenticated; grant select, update on auth.cur to authenticated;
do $$ declare boss uuid; eve uuid;
begin
  insert into auth.users(email, email_confirmed_at) values ('boss@example.com', now()) returning id into boss;
  insert into auth.users(email, email_confirmed_at) values ('eve@example.com', now()) returning id into eve;
  insert into private.admins(email) values ('boss@example.com');
  insert into public.places(city_id, name, name_key, kind, lat, lon, area) values ('london', 'Pottery class', 'potteryclass', 'activity', 51.5, -0.1, 'Soho'), ('london', 'Cafe Lune', 'cafelune', 'food', 51.5, -0.1, null);
  insert into private.place_details values ('london', 'potteryclass', 'Mo-Fr 09:00-17:00', 'https://pottery.example');
  create temp table ids(name text primary key, id uuid); insert into ids values ('boss', boss), ('eve', eve); grant select on ids to authenticated;
end $$;
set role authenticated;
do $$ declare boss uuid := (select id from ids where name = 'boss'); eve uuid := (select id from ids where name = 'eve'); pid bigint; r record;
begin
  -- Signed out and ordinary members are refused for both functions.
  update auth.cur set u = null;
  begin perform public.admin_places(''); raise exception 'anon list'; exception when insufficient_privilege then null; end;
  update auth.cur set u = eve;
  begin perform public.admin_places(''); raise exception 'member list'; exception when others then assert sqlstate = '42501', 'member refused: ' || sqlerrm; end;
  begin perform public.admin_update_place(1, 'Hacked'); raise exception 'member edit'; exception when others then assert sqlstate = '42501', 'member edit refused: ' || sqlerrm; end;

  -- The admin sees activities only, and can edit them.
  update auth.cur set u = boss;
  assert (select count(*) from public.admin_places('')) = 2, 'every kind is listed';
  assert (select count(*) from public.admin_places('soho')) = 1, 'search matches area';
  assert (select count(*) from public.admin_places('zzz')) = 0;
  assert (select hours from public.admin_places('pottery')) = 'Mo-Fr 09:00-17:00' and (select hours from public.admin_places('cafe')) = '', 'saved hours shown, blank when none';
  pid := (select id from public.admin_places('') limit 1);
  perform public.admin_update_place(pid, '  Pottery night ', 'Shoreditch', '£45', null, 'https://example.com/p', array['Creative','Hands-on'], true);
  select * into r from public.admin_places('pottery night'); assert r.name = 'Pottery night' and r.area = 'Shoreditch' and r.note is null and r.listed and r.vibes = array['Creative','Hands-on'], 'edit saved';

  -- Bad values are refused; nothing else about the place changes.
  begin perform public.admin_update_place(pid, ''); raise exception 'empty name'; exception when check_violation then null; end;
  begin perform public.admin_update_place(pid, 'x', null, null, null, 'http://insecure.com'); raise exception 'http url'; exception when check_violation then null; end;
  begin perform public.admin_update_place(pid, 'x', null, null, null, 'javascript:alert(1)'); raise exception 'js url'; exception when check_violation then null; end;
  begin perform public.admin_update_place(pid, 'x', null, null, null, null, array['<b>']); raise exception 'bad vibe'; exception when check_violation then null; end;
  begin perform public.admin_update_place(pid, 'x', null, null, repeat('x', 121)); raise exception 'long note'; exception when check_violation then null; end;
  perform public.admin_update_place(2, 'Cafe Lune 2'); assert (select count(*) from public.admin_places('lune 2')) = 1, 'food cards are editable too';
  begin perform public.admin_update_place(999, 'Nope'); raise exception 'missing'; exception when others then assert sqlstate = 'P0001', 'missing place refused'; end;
  raise notice 'admin_places: all checks passed';
end $$;
reset role;
do $$ begin assert (select name_key || kind || lat::text from public.places where id = 1) = 'potteryclassactivity51.5', 'name key, kind and location untouched'; end $$;
