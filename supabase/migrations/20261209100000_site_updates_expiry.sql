-- Site updates can now have a show-until time, so old news drops off travellers' home page by itself.
-- expires_at is null for "until an admin deletes it". Admins still see every update (admin_updates) so they can delete or re-check old ones.
alter table public.site_updates add column if not exists expires_at timestamptz;
grant select (expires_at) on public.site_updates to authenticated;

-- Travellers get only updates that haven't expired.
create or replace function public.my_updates() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'seen_at', (select s.seen_at from private.updates_seen s where s.user_id = auth.uid()),
    'updates', coalesce((select jsonb_agg(u order by u.published_at desc) from (
      select id, level, title, body, version, published_at, expires_at from public.site_updates
      where expires_at is null or expires_at > now() order by published_at desc limit 20) u), '[]'::jsonb));
$$;

-- Admin: every update including expired ones, newest first.
create or replace function public.admin_updates() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return coalesce((select jsonb_agg(u order by u.published_at desc) from (
    select id, level, title, body, version, published_at, expires_at from public.site_updates order by published_at desc limit 100) u), '[]'::jsonb);
end $$;

-- Admin: post an update; days is how long to show it (null = until deleted, otherwise 1 to 365).
drop function if exists public.admin_add_update(text, text, text, text);
create or replace function public.admin_add_update(l text, t text, b text, v text default null, days int default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  perform private.need_admin();
  if days is not null and days not between 1 and 365 then raise exception 'Choose how long to show it.' using errcode = 'P0001'; end if;
  insert into public.site_updates (level, title, body, version, expires_at)
    values (l, btrim(t), btrim(b), nullif(btrim(v), ''), case when days is null then null else now() + make_interval(days => days) end)
    returning id into new_id;
  return new_id;
end $$;

revoke execute on function public.admin_updates(), public.admin_add_update(text, text, text, text, int) from public, anon;
grant execute on function public.admin_updates(), public.admin_add_update(text, text, text, text, int) to authenticated;
