-- Admin area. Admins are listed by email in private.admins, which browsers can't read or write.
-- An account is an admin only while its email is confirmed and on that list; every admin function checks this itself.
-- Add the first admin once, by hand, in the SQL editor (kept out of this public repo):
--   insert into private.admins(email) values ('<email>');
create table if not exists private.admins (
  email text primary key check (email = lower(btrim(email)) and email ~ '^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}$'),
  added_at timestamptz not null default now(),
  added_by uuid
);
create table if not exists private.settings (
  name text primary key, value text not null, updated_at timestamptz not null default now(), updated_by uuid
);
revoke all on private.admins, private.settings from public, anon, authenticated;

create or replace function private.am_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u join private.admins a on a.email = lower(u.email)
                 where u.id = auth.uid() and u.email_confirmed_at is not null);
$$;
create or replace function private.need_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.am_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
end $$;
-- The key /api routes send, derived from PLACES_KEY (see site/api/sign.js), proves a call came through the server.
create or replace function private.need_server(k text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if k is null or not exists (select 1 from private.server_keys s where s.name = 'places' and s.hash = extensions.digest(k, 'sha256')) then
    raise exception 'Only the Traveller server can do this' using errcode = '42501';
  end if;
end $$;
revoke execute on function private.am_admin(), private.need_admin(), private.need_server(text) from public, anon, authenticated;

-- For the profile page, to show the Admin button. The admin page checks again on every call.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select private.am_admin() $$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return jsonb_build_object(
    'members', (select count(*) from public.profiles),
    'new_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'new_30d', (select count(*) from public.profiles where created_at > now() - interval '30 days'),
    'active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'trips', (select count(*) from public.trips),
    'saved_trips', (select count(*) from public.trips where saved),
    'upcoming_trips', (select count(*) from public.trips where start_date >= current_date),
    'group_trips', (select count(distinct trip_id) from public.trip_members),
    'friendships', (select count(*) from public.friendships where status = 'accepted'),
    'places', (select count(*) from public.places),
    'photos', (select count(*) from public.place_photos) + (select count(*) from public.trip_photos),
    'admins', (select count(*) from private.admins),
    'unlock_key_set', exists (select 1 from private.settings where name = 'unlock_key_hash'),
    'top_cities', (select coalesce(jsonb_agg(jsonb_build_object('city', city_id, 'n', n) order by n desc, city_id), '[]')
                   from (select city_id, count(*) n from public.trips group by city_id order by 2 desc, 1 limit 5) t),
    'signups', (select jsonb_agg(jsonb_build_object('day', d::date, 'n',
                  (select count(*) from public.profiles p where p.created_at >= d and p.created_at < d + interval '1 day')) order by d)
                from generate_series(current_date - 13, current_date, interval '1 day') d)
  );
end $$;

create or replace function public.admin_members(q text default '')
returns table (id uuid, username text, display_name text, email text, joined timestamptz, last_seen timestamptz, trips bigint, admin boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return query
    select p.id, p.username, p.display_name, u.email::text, p.created_at, u.last_sign_in_at,
           (select count(*) from public.trips t where t.owner = p.id),
           exists (select 1 from private.admins a where a.email = lower(u.email))
    from public.profiles p join auth.users u on u.id = p.id
    where coalesce(q, '') = '' or position(lower(left(q, 60)) in lower(p.username || ' ' || p.display_name || ' ' || coalesce(u.email, ''))) > 0
    order by p.created_at desc limit 500;
end $$;

create or replace function public.admin_list()
returns table (email text, added_at timestamptz, has_account boolean, you boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return query
    select a.email, a.added_at,
           exists (select 1 from auth.users u where lower(u.email) = a.email and u.email_confirmed_at is not null),
           exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = a.email)
    from private.admins a order by a.added_at;
end $$;

create or replace function public.admin_add(e text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  insert into private.admins(email, added_by) values (lower(btrim(left(e, 260))), auth.uid()) on conflict (email) do nothing;
end $$;

create or replace function public.admin_remove(e text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = lower(btrim(e))) then
    raise exception 'You can’t remove yourself. Ask another admin.';
  end if;
  delete from private.admins where email = lower(btrim(e));
end $$;

-- The AI access key ("Add your own list"). /api/admin-unlock hashes it with scrypt; only the hash reaches the database.
create or replace function public.admin_set_unlock_hash(h text, k text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  perform private.need_server(k);
  if h !~ '^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$' then raise exception 'Not a key hash' using errcode = '23514'; end if;
  insert into private.settings(name, value, updated_by) values ('unlock_key_hash', h, auth.uid())
    on conflict (name) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by;
end $$;

-- Read by /api/unlock only (it needs the server key).
create or replace function public.unlock_key_hash(k text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_server(k);
  return (select value from private.settings where name = 'unlock_key_hash');
end $$;

revoke execute on function public.is_admin(), public.admin_overview(), public.admin_members(text), public.admin_list(),
  public.admin_add(text), public.admin_remove(text), public.admin_set_unlock_hash(text, text) from public, anon;
grant execute on function public.is_admin(), public.admin_overview(), public.admin_members(text), public.admin_list(),
  public.admin_add(text), public.admin_remove(text), public.admin_set_unlock_hash(text, text) to authenticated;
revoke execute on function public.unlock_key_hash(text) from public;
grant execute on function public.unlock_key_hash(text) to anon, authenticated;
