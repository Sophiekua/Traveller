-- Push alerts for the installed app (Web Push). Each device a traveller turns alerts on for is one row, private to them.
-- The server (/api/push) claims new alerts with its key, sends each once, and removes devices the push service says are gone.
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  -- Only the browsers' own push services: the server never posts anywhere else.
  endpoint text not null check (char_length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9_/:.=%~+-]+$'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}={0,2}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,30}={0,2}$'),
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "see own devices" on public.push_subscriptions;
drop policy if exists "add own devices" on public.push_subscriptions;
drop policy if exists "remove own devices" on public.push_subscriptions;
create policy "see own devices" on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "add own devices" on public.push_subscriptions for insert to authenticated with check (user_id = (select auth.uid()));
create policy "remove own devices" on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon;
grant select, insert, delete on public.push_subscriptions to authenticated;

-- Which alerts have gone out (or were already there when push started), so each is sent once.
create table if not exists private.push_sent (key text primary key, at timestamptz not null default now());
revoke all on private.push_sent from public, anon, authenticated;

-- Everything that could be pushed now: alerts between trip members, friend requests, trip invites, and (on the daily run)
-- a reminder the day before a trip to its owner and the members who joined. Recipients come only from rows that row level
-- security already limited to trip members and friends.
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
    where remind and t.start_date = current_date + 1;
$$;
revoke all on function private.push_candidates(boolean) from public, anon, authenticated;

-- Mark what is already there as sent, so turning push on doesn't replay old alerts.
create or replace function private.push_seed() returns void language sql security definer set search_path = '' as $$
  insert into private.push_sent(key) select c.key from private.push_candidates(false) c on conflict do nothing;
$$;
revoke all on function private.push_seed() from public, anon, authenticated;
select private.push_seed();

-- The server takes up to 200 new alerts with the devices to send them to. Taking marks them sent, so two runs never double up.
create or replace function public.push_claim(k text, remind boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  perform private.need_server(k);
  delete from private.push_sent where at < now() - interval '7 days' and key !~ '^i:';
  with c as (select * from private.push_candidates(remind) limit 200),
  taken as (insert into private.push_sent(key) select c.key from c on conflict do nothing returning key)
  select coalesce(jsonb_agg(jsonb_build_object('msg', c.msg, 'subs', s.subs)), '[]'::jsonb) into out
    from c join taken using (key)
    cross join lateral (select jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)) as subs
                        from public.push_subscriptions d where d.user_id = c.user_id) s
    where s.subs is not null;
  return out;
end $$;

-- The server removes devices the push service says no longer exist.
create or replace function public.push_drop(k text, endpoints text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_server(k);
  delete from public.push_subscriptions where endpoint = any(endpoints[1:200]);
end $$;
revoke all on function public.push_claim(text, boolean), public.push_drop(text, text[]) from public;
grant execute on function public.push_claim(text, boolean), public.push_drop(text, text[]) to anon, authenticated;
