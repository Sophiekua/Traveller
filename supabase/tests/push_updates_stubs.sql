-- Extra stand-ins for the What's new push test (after push_stubs.sql): the updates table and who counts as an admin.
create table private.admins(id uuid primary key);
create function private.need_admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not exists (select 1 from private.admins a where a.id = auth.uid()) then raise exception 'Admins only' using errcode = '42501'; end if; end $$;
create table public.site_updates(id bigint generated always as identity primary key, level text, title text, body text, published_at timestamptz default now(), expires_at timestamptz);
create function public.admin_add_update(l text, t text, b text) returns bigint language plpgsql security definer set search_path = '' as $$
declare i bigint; begin perform private.need_admin(); insert into public.site_updates(level, title, body) values (l, t, b) returning id into i; return i; end $$;
create function public.admin_edit_update(u bigint, t text) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.need_admin(); update public.site_updates set title = t where id = u; end $$;
revoke all on public.site_updates from authenticated; grant select on public.site_updates to authenticated;
