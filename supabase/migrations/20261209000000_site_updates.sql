-- Site updates: admins post notes about changes to Traveller (admin.html, Updates tab).
-- 'major' ones pop up once for each traveller; every update is listed under "What's new".
-- Each account remembers when it last looked (private.updates_seen, so friends who can read a profile can't see it),
-- and the pop-up shows once per account, not once per device.
-- version is optional and matches the app version, so a later service worker "refresh to update" banner can point at its note.
create table if not exists public.site_updates (
  id bigint generated always as identity primary key,
  level text not null check (level in ('major', 'minor')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 5 and 600),
  version text check (version ~ '^\d{1,4}(\.\d{1,4}){0,2}$'),
  published_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index if not exists site_updates_published on public.site_updates (published_at desc);

-- Signed-in travellers can read updates; nobody writes to the table directly, only through the admin_* functions below.
alter table public.site_updates enable row level security;
drop policy if exists "read site updates" on public.site_updates;
create policy "read site updates" on public.site_updates for select to authenticated using (true);
revoke all on public.site_updates from public, anon, authenticated;
grant select (id, level, title, body, version, published_at) on public.site_updates to authenticated;

create table if not exists private.updates_seen (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  seen_at timestamptz not null default now()
);

-- The newest 20 updates and when this account last looked, in one call.
create or replace function public.my_updates() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'seen_at', (select s.seen_at from private.updates_seen s where s.user_id = auth.uid()),
    'updates', coalesce((select jsonb_agg(u order by u.published_at desc) from (
      select id, level, title, body, version, published_at from public.site_updates order by published_at desc limit 20) u), '[]'::jsonb));
$$;

-- Closing the pop-up or opening What's new marks everything up to now as seen.
create or replace function public.seen_updates() returns void
language sql security definer set search_path = '' as $$
  insert into private.updates_seen (user_id) values (auth.uid())
    on conflict (user_id) do update set seen_at = now();
$$;

-- Admin: post an update.
create or replace function public.admin_add_update(l text, t text, b text, v text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  perform private.need_admin();
  insert into public.site_updates (level, title, body, version)
    values (l, btrim(t), btrim(b), nullif(btrim(v), '')) returning id into new_id;
  return new_id;
end $$;

-- Admin: remove an update posted by mistake.
create or replace function public.admin_delete_update(u bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  delete from public.site_updates where id = u;
  if not found then raise exception 'That update no longer exists.' using errcode = 'P0001'; end if;
end $$;

revoke execute on function public.my_updates(), public.seen_updates(), public.admin_add_update(text, text, text, text), public.admin_delete_update(bigint) from public, anon;
grant execute on function public.my_updates(), public.seen_updates(), public.admin_add_update(text, text, text, text), public.admin_delete_update(bigint) to authenticated;
