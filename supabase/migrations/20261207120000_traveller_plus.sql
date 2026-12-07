-- Traveller Plus: a monthly subscription paid through Stripe Checkout.
-- Only the Stripe webhook (through the server, with the key derived from PLACES_KEY) writes a traveller's plan.
-- Travellers read only their own plan. Admins see who pays.
create table if not exists private.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  customer_id text not null check (customer_id ~ '^cus_[A-Za-z0-9]{1,250}$'),
  subscription_id text not null check (subscription_id ~ '^sub_[A-Za-z0-9]{1,250}$'),
  status text not null check (status in ('incomplete','incomplete_expired','trialing','active','past_due','canceled','unpaid','paused')),
  period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);
revoke all on private.subscriptions from public, anon, authenticated;

-- Paid while active or trialing, and while Stripe retries a failed card (past_due), up to two days past the period.
create or replace function private.is_plus(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.subscriptions s where s.user_id = u and s.status in ('active','trialing','past_due')
                 and (s.period_end is null or s.period_end > now() - interval '2 days'));
$$;
revoke execute on function private.is_plus(uuid) from public, anon, authenticated;

create or replace function public.my_plan() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('paid', private.is_plus(auth.uid()), 'status', s.status, 'renews', s.period_end,
                            'ends', coalesce(s.cancel_at_period_end, false), 'customer', s.customer_id is not null)
  from (select 1) one left join private.subscriptions s on s.user_id = auth.uid();
$$;

create or replace function public.my_stripe_customer(k text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_server(k);
  return (select customer_id from private.subscriptions where user_id = auth.uid());
end $$;

create or replace function public.stripe_sync(k text, u uuid, cust text, sub text, st text, pe timestamptz, cape boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_server(k);
  -- A late event about an older subscription doesn't replace a different one that is still live.
  if exists (select 1 from private.subscriptions s where s.user_id = u and s.subscription_id <> sub and private.is_plus(u))
     and st not in ('active','trialing','past_due') then return; end if;
  insert into private.subscriptions as s (user_id, customer_id, subscription_id, status, period_end, cancel_at_period_end)
    values (u, cust, sub, st, pe, coalesce(cape, false))
  on conflict (user_id) do update set customer_id = excluded.customer_id, subscription_id = excluded.subscription_id,
    status = excluded.status, period_end = excluded.period_end, cancel_at_period_end = excluded.cancel_at_period_end, updated_at = now();
end $$;

revoke execute on function public.my_plan(), public.my_stripe_customer(text), public.stripe_sync(text, uuid, text, text, text, timestamptz, boolean) from public, anon;
grant execute on function public.my_plan(), public.my_stripe_customer(text) to authenticated;
grant execute on function public.stripe_sync(text, uuid, text, text, text, timestamptz, boolean) to anon, authenticated;

-- Admin overview and member list now show Traveller Plus.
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
    'plus_members', (select count(*) from private.subscriptions s where private.is_plus(s.user_id)),
    'unlock_key_set', exists (select 1 from private.settings where name = 'unlock_key_hash'),
    'top_cities', (select coalesce(jsonb_agg(jsonb_build_object('city', city_id, 'n', n) order by n desc, city_id), '[]')
                   from (select city_id, count(*) n from public.trips group by city_id order by 2 desc, 1 limit 5) t),
    'signups', (select jsonb_agg(jsonb_build_object('day', d::date, 'n',
                  (select count(*) from public.profiles p where p.created_at >= d and p.created_at < d + interval '1 day')) order by d)
                from generate_series(current_date - 13, current_date, interval '1 day') d)
  );
end $$;

drop function if exists public.admin_members(text);
create or replace function public.admin_members(q text default '')
returns table (id uuid, username text, display_name text, email text, joined timestamptz, last_seen timestamptz, trips bigint, admin boolean, plus boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return query
    select p.id, p.username, p.display_name, u.email::text, p.created_at, u.last_sign_in_at,
           (select count(*) from public.trips t where t.owner = p.id),
           exists (select 1 from private.admins a where a.email = lower(u.email)),
           private.is_plus(p.id)
    from public.profiles p join auth.users u on u.id = p.id
    where coalesce(q, '') = '' or position(lower(left(q, 60)) in lower(p.username || ' ' || p.display_name || ' ' || coalesce(u.email, ''))) > 0
    order by p.created_at desc limit 500;
end $$;

revoke execute on function public.admin_members(text) from public, anon;
grant execute on function public.admin_members(text) to authenticated;
