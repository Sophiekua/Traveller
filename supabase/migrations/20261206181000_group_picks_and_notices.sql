-- Group trips: members say when their picks are done, add their own places, and get notices.
alter table public.trip_members add column picked_at timestamptz;

-- Places a member (not the owner) adds to a trip's options. The owner's own places stay in trips.options.
create table public.member_options (
  trip_id uuid not null references public.trips(id) on delete cascade,
  id text not null check (id ~ '^[a-z]{2,20}-\d{1,20}$'),
  added_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null check (kind in ('food','sight','nature','activity','workshop','shopping')),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  blurb text not null default '' check (char_length(blurb) <= 120),
  url text check (url is null or (url ~ '^https://' and char_length(url) <= 500)),
  cost text check (cost is null or char_length(cost) <= 30),
  area text check (area is null or char_length(area) <= 80),
  created_at timestamptz not null default now(),
  primary key (trip_id, id)
);
create index member_options_added_by on public.member_options (added_by);
alter table public.member_options enable row level security;
create policy "members see added places" on public.member_options for select to authenticated
  using (private.is_trip_member(trip_id, (select auth.uid())));
create policy "members add places" on public.member_options for insert to authenticated
  with check (added_by = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())));
create policy "adder or owner removes" on public.member_options for delete to authenticated
  using (added_by = (select auth.uid()) or exists (select 1 from public.trips t where t.id = trip_id and t.owner = (select auth.uid())));

-- Notices between members of a trip: 'picked' (a member finished choosing) and 'built' (the itinerary is ready).
create table public.notices (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  kind text not null check (kind in ('picked','built')),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notices_user on public.notices (user_id, read_at);
create index notices_actor on public.notices (actor);
create index notices_trip on public.notices (trip_id);
alter table public.notices enable row level security;
create policy "read own notices" on public.notices for select to authenticated using (user_id = (select auth.uid()));
create policy "members notify members" on public.notices for insert to authenticated
  with check (actor = (select auth.uid()) and user_id <> actor
    and private.is_trip_member(trip_id, (select auth.uid())) and private.is_trip_member(trip_id, user_id));
create policy "mark own notices read" on public.notices for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "clear own notices" on public.notices for delete to authenticated using (user_id = (select auth.uid()));
