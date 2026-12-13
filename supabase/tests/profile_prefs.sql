-- Run on a scratch Postgres: stubs.sql, 20261206125939_traveller_schema.sql (or the profiles table), 20261213010000_profile_language_currency.sql, then this file.
\set ON_ERROR_STOP 1
do $$ declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id) values (u);
  insert into public.profiles (id, username, display_name) values (u, 'prefs.user', 'Prefs') on conflict do nothing;
  update public.profiles set lang = 'fr', currency = 'EUR' where id = u;
  assert (select lang || currency from public.profiles where id = u) = 'frEUR', 'prefs saved';
  update public.profiles set lang = null, currency = null where id = u;
  assert (select lang is null and currency is null from public.profiles where id = u), 'prefs optional';
  begin update public.profiles set lang = 'English!' where id = u; assert false, 'bad lang accepted';
  exception when check_violation then null; end;
  begin update public.profiles set currency = 'euro' where id = u; assert false, 'bad currency accepted';
  exception when check_violation then null; end;
  raise notice 'profile_prefs ok';
end $$;
