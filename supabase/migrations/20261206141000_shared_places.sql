-- Places travellers share from "Add your own list". Others see a place only once 2 different travellers added it.
create table public.shared_places (
  id bigint generated always as identity primary key,
  city_id text not null check (city_id ~ '^[a-z]{2,20}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  name_key text not null check (name_key ~ '^[a-z0-9]{1,80}$'),
  kind text not null check (kind in ('food','sight','nature','activity')),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  url text check (url is null or (url ~ '^https://' and char_length(url) <= 500)),
  added_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (added_by, city_id, name_key)
);
create index shared_places_city_key on public.shared_places (city_id, name_key);
alter table public.shared_places enable row level security;

create policy "see own shared places" on public.shared_places for select to authenticated using (added_by = (select auth.uid()));
create policy "share places as yourself" on public.shared_places for insert to authenticated with check (added_by = (select auth.uid()));
create policy "delete own shared places" on public.shared_places for delete to authenticated using (added_by = (select auth.uid()));

-- At most 100 shared places per person per day, to slow down spam.
create or replace function private.limit_shared_places() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.shared_places where added_by = new.added_by and created_at > now() - interval '1 day') >= 100 then
    raise exception 'You have shared a lot of places today. Try again tomorrow.';
  end if;
  return new;
end $$;
create trigger shared_places_limit before insert on public.shared_places for each row execute function private.limit_shared_places();

-- What a traveller sees for a city: places 2+ people added, plus their own. Never says who added them.
create or replace function public.community_places(c text)
returns table (name text, kind text, lat double precision, lon double precision, url text, adders int, mine boolean)
language sql stable security definer set search_path = '' as $$
  select (array_agg(s.name order by s.created_at))[1], (array_agg(s.kind order by s.created_at))[1],
         (array_agg(s.lat order by s.created_at))[1], (array_agg(s.lon order by s.created_at))[1],
         (array_agg(s.url order by s.created_at) filter (where s.url is not null))[1],
         count(distinct s.added_by)::int, bool_or(s.added_by = auth.uid())
  from public.shared_places s
  where auth.uid() is not null and s.city_id = c
  group by s.name_key
  having count(distinct s.added_by) >= 2 or bool_or(s.added_by = auth.uid())
  order by 6 desc, 1 limit 30;
$$;
revoke execute on function public.community_places(text) from public, anon;
grant execute on function public.community_places(text) to authenticated;
revoke execute on function private.limit_shared_places() from public, anon, authenticated;
