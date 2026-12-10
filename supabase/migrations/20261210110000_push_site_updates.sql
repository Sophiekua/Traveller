-- Device alerts for What's new posts: when an admin posts an update, everyone with alerts on gets one notification, once.
-- Posting stays admin-only (admin_add_update checks need_admin; the table has no direct write access). Existing posts are
-- marked as sent below so turning this on doesn't alert for old news.
create or replace function private.push_candidates(remind boolean)
returns table (key text, user_id uuid, msg jsonb)
language sql stable security definer set search_path = '' as $$
  select 'n:' || n.id, n.user_id, jsonb_build_object('kind', n.kind, 'who', p.display_name, 'city', t.city_id)
    from public.notices n join public.profiles p on p.id = n.actor join public.trips t on t.id = n.trip_id
    where n.read_at is null and n.created_at > now() - interval '1 day'
  union all
  select 'f:' || f.id, f.addressee, jsonb_build_object('kind', 'friend', 'who', p.display_name)
    from public.friendships f join public.profiles p on p.id = f.requester
    where f.status = 'pending' and f.created_at > now() - interval '1 day'
  union all
  select 'i:' || m.trip_id || ':' || m.user_id, m.user_id, jsonb_build_object('kind', 'invite', 'who', p.display_name, 'city', t.city_id)
    from public.trip_members m join public.trips t on t.id = m.trip_id join public.profiles p on p.id = t.owner
    where m.status = 'invited' and t.start_date >= current_date
  union all
  select 'r:' || t.id || ':' || u.id || ':' || t.start_date, u.id, jsonb_build_object('kind', 'remind', 'city', t.city_id)
    from public.trips t cross join lateral (select t.owner as id union select m.user_id from public.trip_members m where m.trip_id = t.id and m.status = 'joined') u
    where remind and t.start_date = current_date + 1
  union all
  select 'fl:' || x.id || ':' || x.dep_date, x.user_id,
         jsonb_build_object('kind', 'flight', 'flight', x.flight_no, 'to', x.to_code, 'time', to_char(x.dep_time, 'HH24:MI'))
    from public.trip_flights x
    where remind and x.dep_date = current_date + 1
  union all
  -- A What's new post, once for each person with alerts on. The key holds the post id, so editing a post never re-sends it,
  -- and expired posts are skipped. Recipients are only people who turned alerts on.
  select 'u:' || s.id || ':' || d.user_id, d.user_id, jsonb_build_object('kind', 'update', 'title', s.title)
    from public.site_updates s cross join (select distinct user_id from public.push_subscriptions) d
    where s.published_at > now() - interval '1 day' and (s.expires_at is null or s.expires_at > now());
$$;
revoke all on function private.push_candidates(boolean) from public, anon, authenticated;
select private.push_seed();
