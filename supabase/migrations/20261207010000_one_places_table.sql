-- One places table. Places shared from "Add your own list" used to live in shared_places; they are now rows in
-- places (source 'list'), and who added each one is in place_adders. Places from itineraries people save are added
-- too (source 'api'). Feedback (stars and what people spent) adjusts each place's rating and typical price.

-- Postgres regexes allow at most 255 repeats, so the earlier {1,290} link check failed on every link. Check length separately.
alter table public.places drop constraint places_url_check,
  add constraint places_url_check check (url ~ '^https://[^\s<>"'']+$' and char_length(url) <= 298);

alter table public.places add column source text not null default 'traveller' check (source in ('traveller','claude','list','api'));
update public.places set source = checked;

create table public.place_adders (
  place_id bigint not null references public.places (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url text check (url is null or (url ~ '^https://[^\s<>"'']+$' and char_length(url) <= 298)),
  created_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
create index place_adders_user on public.place_adders (user_id);
alter table public.place_adders enable row level security;
-- Adding goes through share_places (it makes the place first). You see and remove only your own.
create policy "see own adds" on public.place_adders for select to authenticated using (user_id = (select auth.uid()));
create policy "remove own adds" on public.place_adders for delete to authenticated using (user_id = (select auth.uid()));

-- Move what was shared before.
insert into public.places (city_id, name, name_key, kind, lat, lon, added_by, source)
  select distinct on (city_id, name_key) city_id, name, name_key, kind, lat, lon, added_by, 'list'
  from public.shared_places order by city_id, name_key, created_at
  on conflict (city_id, name_key) do nothing;
insert into public.place_adders (place_id, user_id, url, created_at)
  select p.id, s.added_by, case when s.url ~ '^https://[^\s<>"'']+$' and char_length(s.url) <= 298 then s.url end, s.created_at
  from public.shared_places s join public.places p on p.city_id = s.city_id and p.name_key = s.name_key
  on conflict do nothing;

drop function public.community_places(text);
drop table public.shared_places;
drop function private.limit_shared_places();

-- The valid rows of a list of places sent by the app (first 60): bad kinds become 'activity', bad links are dropped.
create or replace function private.place_rows(rows jsonb)
returns table (city_id text, name text, name_key text, kind text, lat float8, lon float8, url text, cost text, note text, area text)
language sql immutable set search_path = '' as $$
  select distinct on (r.city_id, r.name_key) r.city_id, left(btrim(r.name), 80), r.name_key,
         case when r.kind in ('food','sight','nature','activity','workshop','shopping','beauty') then r.kind else 'activity' end, r.lat, r.lon,
         case when r.url ~ '^https://[^\s<>"'']+$' and char_length(r.url) <= 298 then r.url end, nullif(left(r.cost, 30), ''), nullif(left(r.note, 120), ''), nullif(left(r.area, 60), '')
  from (select * from jsonb_to_recordset(case when jsonb_typeof(rows) = 'array' then rows else '[]'::jsonb end)
          as x(city_id text, name text, name_key text, kind text, lat float8, lon float8, url text, cost text, note text, area text) limit 60) r
  where r.city_id ~ '^[a-z]{2,20}$' and r.name_key ~ '^[a-z0-9]{1,80}$' and char_length(btrim(coalesce(r.name, ''))) between 1 and 80
    and r.lat between -90 and 90 and r.lon between -180 and 180;
$$;
revoke execute on function private.place_rows(jsonb) from public, anon, authenticated;

-- Share places from your list: adds each place once (unlisted) and notes that you added it. 100 a day per person.
create or replace function public.share_places(rows jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n int;
begin
  if me is null then raise exception 'Sign in to share places'; end if;
  if (select count(*) from public.place_adders where user_id = me and created_at > now() - interval '1 day') >= 100 then
    raise exception 'You have shared a lot of places today. Try again tomorrow.';
  end if;
  insert into public.places (city_id, name, name_key, kind, lat, lon, added_by, source)
    select r.city_id, r.name, r.name_key, r.kind, r.lat, r.lon, me, 'list' from private.place_rows(rows) r
    on conflict (city_id, name_key) do nothing;
  insert into public.place_adders (place_id, user_id, url)
    select p.id, me, r.url from private.place_rows(rows) r join public.places p on p.city_id = r.city_id and p.name_key = r.name_key
    on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.my_shared_places(c text)
returns table (id bigint, name text, kind text, url text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.kind, a.url from public.place_adders a join public.places p on p.id = a.place_id
  where a.user_id = auth.uid() and p.city_id = c order by a.created_at;
$$;

-- What a traveller sees for a city: places 2+ people added from their lists, plus their own. Never says who added them.
create or replace function public.community_places(c text)
returns table (name text, kind text, lat double precision, lon double precision, url text, adders int, mine boolean)
language sql stable security definer set search_path = '' as $$
  select p.name, p.kind, p.lat, p.lon, (array_agg(a.url order by a.created_at) filter (where a.url is not null))[1],
         count(*)::int, bool_or(a.user_id = auth.uid())
  from public.places p join public.place_adders a on a.place_id = p.id
  where auth.uid() is not null and p.city_id = c
  group by p.id
  having count(*) >= 2 or bool_or(a.user_id = auth.uid())
  order by 6 desc, 1 limit 30;
$$;

-- Places in an itinerary someone saved: added once and listed for suggestions, so later trips need fewer API calls.
-- Existing details are never overwritten. 60 a call, 150 a day per person. Returns how many were newly listed.
create or replace function public.save_places(rows jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); room int; n int;
begin
  if me is null then raise exception 'Sign in to save places'; end if;
  if jsonb_typeof(rows) <> 'array' then return 0; end if;
  room := 150 - (select count(*) from public.places where added_by = me and source = 'api' and created_at > now() - interval '1 day');
  if room <= 0 then return 0; end if;
  with r as (
    select * from private.place_rows(rows) limit room
  ), up as (
    insert into public.places as p (city_id, name, name_key, kind, lat, lon, added_by, url, cost, note, area, listed, source)
      select city_id, name, name_key, kind, lat, lon, me, url, cost, note, area, true, 'api' from r
    on conflict (city_id, name_key) do update set listed = true,
      url = coalesce(p.url, excluded.url), cost = coalesce(p.cost, excluded.cost), note = coalesce(p.note, excluded.note), area = coalesce(p.area, excluded.area)
      where not p.listed
    returning 1
  ) select count(*) into n from up;
  return n;
end $$;

revoke execute on function public.share_places(jsonb), public.my_shared_places(text), public.community_places(text), public.save_places(jsonb) from public, anon;
grant execute on function public.share_places(jsonb), public.my_shared_places(text), public.community_places(text), public.save_places(jsonb) to authenticated;

-- Feedback: a rating, what you spent per person in pounds, or both.
alter table public.place_ratings alter column rating drop not null,
  add column paid_gbp smallint check (paid_gbp between 0 and 5000),
  add constraint place_ratings_something check (rating is not null or paid_gbp is not null);

-- What a city's cards show: average rating, the typical spend (median, once 2+ people said), and recent public photos.
drop function public.place_info(text);
create function public.place_info(c text)
returns table (name_key text, rating numeric, ratings int, paid numeric, paid_n int, photos jsonb)
language sql stable security definer set search_path = '' as $$
  select p.name_key,
         (select round(avg(r.rating), 1) from public.place_ratings r where r.place_id = p.id),
         (select count(r.rating)::int from public.place_ratings r where r.place_id = p.id),
         (select percentile_cont(0.5) within group (order by r.paid_gbp)::numeric from public.place_ratings r where r.place_id = p.id and r.paid_gbp is not null),
         (select count(r.paid_gbp)::int from public.place_ratings r where r.place_id = p.id),
         coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'path', x.path) order by x.created_at desc)
                   from (select ph.id, ph.path, ph.created_at from public.place_photos ph where ph.place_id = p.id and not ph.hidden order by ph.created_at desc limit 10) x), '[]'::jsonb)
  from public.places p
  where auth.uid() is not null and p.city_id = c;
$$;
revoke execute on function public.place_info(text) from public, anon;
grant execute on function public.place_info(text) to authenticated;

-- Adding to the database by hand: the 20 a day counts only places added that way, not ones saved from itineraries.
create or replace function public.contribute_place(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pid bigint; was boolean;
begin
  if me is null then raise exception 'Sign in to add places'; end if;
  if (select count(*) from public.places where added_by = me and source in ('traveller','claude') and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You’ve added 20 places today. Thanks! Try again tomorrow.';
  end if;
  select id into pid from public.places where city_id = p->>'city_id' and name_key = p->>'name_key';
  was := pid is null;
  if was then
    insert into public.places (city_id, name, name_key, kind, lat, lon, added_by, url, cost, note, area, vibes, listed, checked, source)
    values (p->>'city_id', p->>'name', p->>'name_key', p->>'kind', (p->>'lat')::float8, (p->>'lon')::float8, me,
      nullif(p->>'url', ''), nullif(p->>'cost', ''), nullif(p->>'note', ''), nullif(p->>'area', ''),
      coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(p->'vibes', '[]'::jsonb)) v), '{}'), true,
      case when p->>'checked' = 'claude' then 'claude' else 'traveller' end,
      case when p->>'checked' = 'claude' then 'claude' else 'traveller' end)
    returning id into pid;
  else
    update public.places x set listed = true,
      url = coalesce(x.url, nullif(p->>'url', '')), cost = coalesce(x.cost, nullif(p->>'cost', '')),
      note = coalesce(x.note, nullif(p->>'note', '')), area = coalesce(x.area, nullif(p->>'area', '')),
      vibes = case when cardinality(x.vibes) = 0 then coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(p->'vibes', '[]'::jsonb)) v), '{}') else x.vibes end
    where x.id = pid;
  end if;
  return jsonb_build_object('id', pid, 'added', was);
end $$;
