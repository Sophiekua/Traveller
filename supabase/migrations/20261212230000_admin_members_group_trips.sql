-- Admin > Members: a member's trip count includes group trips they have joined, not only trips they organise.
-- Each trip counts once per member, even if the organiser is also listed in trip_members.
drop function if exists public.admin_members(text);
create or replace function public.admin_members(q text default '')
returns table (id uuid, username text, display_name text, email text, joined timestamptz, last_seen timestamptz, trips bigint, admin boolean, plus boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return query
    select p.id, p.username, p.display_name, u.email::text, p.created_at, u.last_sign_in_at,
           (select count(*) from (
              select t.id from public.trips t where t.owner = p.id
              union
              select m.trip_id from public.trip_members m where m.user_id = p.id and m.status = 'joined'
            ) x),
           exists (select 1 from private.admins a where a.email = lower(u.email)),
           private.is_plus(p.id)
    from public.profiles p join auth.users u on u.id = p.id
    where coalesce(q, '') = '' or position(lower(left(q, 60)) in lower(p.username || ' ' || p.display_name || ' ' || coalesce(u.email, ''))) > 0
    order by p.created_at desc limit 500;
end $$;

revoke execute on function public.admin_members(text) from public, anon;
grant execute on function public.admin_members(text) to authenticated;
