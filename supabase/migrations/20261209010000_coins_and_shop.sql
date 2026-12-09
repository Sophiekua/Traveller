-- Coins and the avatar shop. Travellers earn coins for adding to Traveller (new places, shared photos, ratings,
-- check-ins) and spend them on items for their avatar. Only the database awards and spends coins: awards come from
-- triggers on the tables people already write to, each action earns once (one key per traveller, reason and place or
-- trip day) and a day's awards stop at a cap. Nobody can write the ledger, their items or their look directly.

-- What the shop sells. The page draws each item; site/avatar.js lists the same ids, slots, prices and rarities.
create table if not exists public.shop_items (
  id text primary key check (id ~ '^[a-z_]{2,20}$'),
  slot text not null check (slot in ('outfit','head','face','neck','hand','pet','pose')),
  price int not null check (price >= 10),
  rarity text not null check (rarity in ('common','uncommon','rare','epic','legendary'))
);
alter table public.shop_items enable row level security;
create policy "signed-in travellers see the shop" on public.shop_items for select to authenticated using (true);
revoke insert, update, delete, truncate on public.shop_items from public, anon, authenticated;
insert into public.shop_items (id, slot, price, rarity) values
  ('sunnies', 'face', 10, 'common'), ('bucket', 'head', 20, 'common'), ('beret', 'head', 45, 'uncommon'), ('scarf', 'neck', 75, 'rare'), ('crown', 'head', 160, 'epic'),
  ('stripes', 'outfit', 15, 'common'), ('raincoat', 'outfit', 40, 'uncommon'), ('linen', 'outfit', 85, 'rare'), ('sequin', 'outfit', 220, 'epic'),
  ('pug', 'pet', 50, 'uncommon'), ('cat', 'pet', 60, 'uncommon'), ('parrot', 'pet', 140, 'rare'), ('fox', 'pet', 400, 'legendary'),
  ('map', 'hand', 10, 'common'), ('camera', 'hand', 35, 'uncommon'), ('lantern', 'hand', 90, 'rare'),
  ('woodsword', 'hand', 25, 'common'), ('foil', 'hand', 110, 'rare'), ('cutlass', 'hand', 450, 'legendary'),
  ('wave', 'pose', 30, 'common'), ('hop', 'pose', 60, 'uncommon'), ('twirl', 'pose', 130, 'rare'), ('stardust', 'pose', 260, 'epic')
on conflict (id) do update set slot = excluded.slot, price = excluded.price, rarity = excluded.rarity;

-- The ledger of coins earned. Private: read through my_coins only.
create table if not exists private.coin_awards (
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('place','list','photo','rating','checkin')),
  ref text not null check (char_length(ref) <= 80),
  coins int not null check (coins >= 0),
  at timestamptz not null default now(),
  primary key (user_id, reason, ref)
);
create index if not exists coin_awards_today on private.coin_awards (user_id, at);
revoke all on private.coin_awards from public, anon, authenticated;

-- Items bought (with what was paid, so the balance never depends on today's prices) and what each traveller wears.
create table if not exists public.owned_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null references public.shop_items (id),
  paid int not null check (paid >= 0),
  bought_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.owned_items enable row level security;
create policy "see own items" on public.owned_items for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.owned_items from public, anon, authenticated;

create table if not exists public.avatar_looks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  look jsonb not null default '{}'::jsonb check (jsonb_typeof(look) = 'object' and pg_column_size(look) < 1000),
  updated_at timestamptz not null default now()
);
alter table public.avatar_looks enable row level security;
create policy "own look, or a friend's" on public.avatar_looks for select to authenticated
  using (user_id = (select auth.uid()) or private.are_friends((select auth.uid()), user_id));
revoke insert, update, delete, truncate on public.avatar_looks from public, anon, authenticated;

-- Award coins once for an action, up to the day's cap (a rolling 24 hours). One traveller's awards and purchases
-- run one at a time, so two at once can't both slip under the cap or spend the same coins.
create or replace function private.award(u uuid, why text, coins int, ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare daily_cap constant int := 100; got int;
begin
  if u is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('coins:' || u::text, 0));
  if exists (select 1 from private.coin_awards a where a.user_id = u and a.reason = why and a.ref = award.ref) then return; end if;
  select coalesce(sum(a.coins), 0) into got from private.coin_awards a where a.user_id = u and a.at > now() - interval '1 day';
  insert into private.coin_awards (user_id, reason, ref, coins) values (u, why, award.ref, greatest(0, least(award.coins, daily_cap - got)))
  on conflict do nothing;
end $$;
revoke execute on function private.award(uuid, text, int, text) from public, anon, authenticated;

create or replace function private.coins_for_rating() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform private.award(new.user_id, 'rating', 2, new.place_id::text); return null; end $$;
create or replace function private.coins_for_photo() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform private.award(new.user_id, 'photo', 5, new.place_id::text); return null; end $$;
-- Places added to the database by hand (or checked by Claude) earn 10; places shared from a list earn 3. Places saved
-- from itineraries, or noted only so they can be rated (not listed), earn nothing.
create or replace function private.coins_for_place() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.source in ('traveller', 'claude') and new.listed then perform private.award(new.added_by, 'place', 10, new.id::text);
  elsif new.source = 'list' then perform private.award(new.added_by, 'list', 3, new.id::text); end if;
  return null;
end $$;
create or replace function private.coins_for_checkin() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform private.award(new.user_id, 'checkin', 3, new.trip_id::text || ':' || new.day); return null; end $$;
revoke execute on function private.coins_for_rating(), private.coins_for_photo(), private.coins_for_place(), private.coins_for_checkin() from public, anon, authenticated;

drop trigger if exists coins_for_rating on public.place_ratings;
create trigger coins_for_rating after insert or update of rating on public.place_ratings
  for each row when (new.rating is not null) execute function private.coins_for_rating();
drop trigger if exists coins_for_photo on public.place_photos;
create trigger coins_for_photo after insert on public.place_photos for each row execute function private.coins_for_photo();
drop trigger if exists coins_for_place on public.places;
create trigger coins_for_place after insert on public.places for each row when (new.added_by is not null) execute function private.coins_for_place();
drop trigger if exists coins_for_checkin on public.trip_checkins;
create trigger coins_for_checkin after insert on public.trip_checkins for each row execute function private.coins_for_checkin();

-- Thank people for what they added before coins existed (dated then, so it doesn't count against today's cap).
insert into private.coin_awards (user_id, reason, ref, coins, at)
  select added_by, case when source = 'list' then 'list' else 'place' end, id::text, case when source = 'list' then 3 else 10 end, created_at
  from public.places where added_by is not null and (source = 'list' or (source in ('traveller', 'claude') and listed))
  union all select user_id, 'rating', place_id::text, 2, updated_at from public.place_ratings where rating is not null
  union all select distinct on (user_id, place_id) user_id, 'photo', place_id::text, 5, created_at from public.place_photos
  union all select user_id, 'checkin', trip_id::text || ':' || day, 3, created_at from public.trip_checkins
on conflict do nothing;

-- Your coins (earned minus spent), what you've earned in the last day, your items and your look.
create or replace function private.coin_state(u uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'coins', coalesce((select sum(coins) from private.coin_awards where user_id = u), 0) - coalesce((select sum(paid) from public.owned_items where user_id = u), 0),
    'today', coalesce((select sum(coins) from private.coin_awards where user_id = u and at > now() - interval '1 day'), 0),
    'owned', coalesce((select jsonb_agg(item_id order by bought_at, item_id) from public.owned_items where user_id = u), '[]'::jsonb),
    'look', coalesce((select look from public.avatar_looks where user_id = u), '{}'::jsonb));
$$;
revoke execute on function private.coin_state(uuid) from public, anon, authenticated;

create or replace function public.my_coins() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to see your coins'; end if;
  return private.coin_state(auth.uid());
end $$;

create or replace function public.buy_item(i text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); price int; have int;
begin
  if me is null then raise exception 'Sign in to shop'; end if;
  perform pg_advisory_xact_lock(hashtextextended('coins:' || me::text, 0));
  select s.price into price from public.shop_items s where s.id = i;
  if price is null then raise exception 'That item isn’t in the shop'; end if;
  if exists (select 1 from public.owned_items where user_id = me and item_id = i) then raise exception 'You already have that'; end if;
  have := (private.coin_state(me)->>'coins')::int;
  if have < price then raise exception 'You need % more coins for that', price - have; end if;
  insert into public.owned_items (user_id, item_id, paid) values (me, i, price);
  return private.coin_state(me);
end $$;

-- Wear items: keeps only items you own, each in its own slot, and returns the look that was saved.
create or replace function public.set_look(l jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); clean jsonb;
begin
  if me is null then raise exception 'Sign in to change your look'; end if;
  select coalesce(jsonb_object_agg(s.slot, s.id), '{}'::jsonb) into clean
  from public.owned_items o join public.shop_items s on s.id = o.item_id
  where o.user_id = me and jsonb_typeof(l) = 'object' and l->>s.slot = s.id;
  insert into public.avatar_looks (user_id, look, updated_at) values (me, clean, now())
  on conflict (user_id) do update set look = excluded.look, updated_at = now();
  return clean;
end $$;

revoke execute on function public.my_coins(), public.buy_item(text), public.set_look(jsonb) from public, anon;
grant execute on function public.my_coins(), public.buy_item(text), public.set_look(jsonb) to authenticated;
grant select on public.shop_items, public.owned_items, public.avatar_looks to authenticated;
