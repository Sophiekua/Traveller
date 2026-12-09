-- Run on a scratch Postgres 16: coins_stubs.sql, migrations/20261209010000_coins_and_shop.sql, then this file.
-- Travellers act as the "authenticated" role, so grants and row level security are really tested.
\set ON_ERROR_STOP 1
set role authenticated;
do $$ declare pal uuid := '00000000-0000-0000-0000-00000000000a'; eve uuid := '00000000-0000-0000-0000-00000000000b'; trip uuid := gen_random_uuid(); j jsonb; n int;
begin
  -- 1. Signed out: no coins, no shopping.
  begin perform public.my_coins(); raise exception 'signed-out coins'; exception when others then if sqlerrm like 'signed-out%' then raise; end if; end;
  begin perform public.buy_item('sunnies'); raise exception 'signed-out buy'; exception when others then if sqlerrm like 'signed-out%' then raise; end if; end;

  -- 2. Back-fill: what pal added and rated before coins existed already counts (10 for the place, 2 for the rating).
  update auth.cur set u = pal;
  assert (public.my_coins()->>'coins')::int = 12, 'back-filled: ' || public.my_coins();

  -- 3. A rating earns once per place: changing it, or removing and rating again, earns nothing more.
  insert into public.places(city_id, name_key, added_by, source) values ('rome', 'api1', pal, 'api'); -- saved from an itinerary: no coins
  assert (public.my_coins()->>'coins')::int = 12, 'api places earn nothing';
  insert into public.place_ratings(place_id, rating) values (2, 5);
  assert (public.my_coins()->>'coins')::int = 14, 'rating +2';
  update public.place_ratings set rating = 3 where place_id = 2;
  delete from public.place_ratings where place_id = 2; insert into public.place_ratings(place_id, rating) values (2, 4);
  assert (public.my_coins()->>'coins')::int = 14, 'no repeat for the same place';
  -- Only what you spent, no stars: nothing until a star rating is added.
  insert into public.places(city_id, name_key, added_by, source) values ('rome', 'lst', pal, 'list'); -- +3, place 3
  insert into public.place_ratings(place_id, paid_gbp) values (3, 12);
  assert (public.my_coins()->>'coins')::int = 17, 'list place +3, spend only +0';
  update public.place_ratings set rating = 5 where place_id = 3;
  assert (public.my_coins()->>'coins')::int = 19, 'stars added later +2';

  -- 4. Photos: 5 for the first shared photo of each place. New places: 10. Check-ins: 3 a day.
  insert into public.place_photos(place_id, path) values (2, 'a'); insert into public.place_photos(place_id, path) values (2, 'b');
  insert into public.places(city_id, name_key, added_by, source, listed) values ('rome', 'new1', pal, 'traveller', true);
  insert into public.places(city_id, name_key, added_by, source) values ('rome', 'rateonly', pal, 'traveller'); -- noted only to rate it: nothing
  insert into public.trip_checkins(trip_id, day) values (trip, 0); insert into public.trip_checkins(trip_id, day) values (trip, 1);
  assert (public.my_coins()->>'coins')::int = 19 + 5 + 10 + 6, 'photo, place, check-ins: ' || public.my_coins();
  assert (public.my_coins()->>'today')::int = 2 + 3 + 2 + 5 + 10 + 6, 'today counts only the last day';

  -- 5. Nobody can award themselves coins, read the ledger, or hand themselves items.
  begin perform private.award(pal, 'place', 999, 'x'); raise exception 'award called'; exception when insufficient_privilege then null; end;
  begin perform count(*) from private.coin_awards; raise exception 'ledger read'; exception when insufficient_privilege then null; end;
  begin insert into public.owned_items(user_id, item_id, paid) values (pal, 'fox', 0); raise exception 'free item'; exception when insufficient_privilege then null; end;
  begin insert into public.avatar_looks(user_id, look) values (pal, '{"pet":"fox"}'); raise exception 'look written'; exception when insufficient_privilege then null; end;
  begin update public.shop_items set price = 10; raise exception 'price changed'; exception when insufficient_privilege then null; end;

  -- 6. Shopping: spend coins once per item, never more than you have.
  begin perform public.buy_item('fox'); raise exception 'too dear'; exception when others then if sqlerrm not like '%more coins%' then raise; end if; end;
  begin perform public.buy_item('nope'); raise exception 'unknown'; exception when others then if sqlerrm not like '%isn’t in the shop%' then raise; end if; end;
  j := public.buy_item('sunnies');
  assert (j->>'coins')::int = 30, 'spent 10: ' || j;
  assert j->'owned' = '["sunnies"]', 'owns sunnies';
  begin perform public.buy_item('sunnies'); raise exception 'bought twice'; exception when others then if sqlerrm not like '%already have%' then raise; end if; end;
  assert (public.buy_item('bucket')->>'coins')::int = 10, 'spent 20';

  -- 7. Wearing: only owned items, each in its own slot; anything else is dropped.
  j := public.set_look('{"face":"sunnies","head":"crown","pet":"<b>","hand":"bucket","x":"bucket"}');
  assert j = '{"face":"sunnies"}', 'look cleaned: ' || j;
  assert public.my_coins()->'look' = '{"face":"sunnies"}', 'look saved';

  -- 8. Friends see your look; others don't.
  update auth.cur set u = eve;
  assert (select count(*) from public.avatar_looks where user_id = pal) = 0, 'stranger sees look';
  assert (select count(*) from public.owned_items where user_id = pal) = 0, 'stranger sees items';
  insert into public.friendships(requester, addressee, status) values (pal, eve, 'accepted');
  assert (select look->>'face' from public.avatar_looks where user_id = pal) = 'sunnies', 'friend sees look';

  -- 9. A day's coins stop at the cap, so a flood of junk places can't buy the shop.
  for n in 1..20 loop insert into public.places(city_id, name_key, added_by, source, listed) values ('rome', 'junk' || n, eve, 'traveller', true); end loop;
  assert (public.my_coins()->>'coins')::int = 100, 'daily cap: ' || public.my_coins();
  raise notice 'coins and shop: all passed';
end $$;
