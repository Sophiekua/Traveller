-- End-of-day check-ins: which stops each person went to, and anywhere they went instead. Points count only these.
-- A day can be checked in once its date has come (a day of slack for time zones). Friends and trip members can read them for profiles.
create table public.trip_checkins (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day smallint not null check (day between 0 and 60),
  went text[] not null default '{}' check (cardinality(went) <= 30),
  extra jsonb not null default '[]'::jsonb check (jsonb_typeof(extra) = 'array' and jsonb_array_length(extra) <= 8 and pg_column_size(extra) < 4000),
  created_at timestamptz not null default now(),
  primary key (trip_id, user_id, day)
);
create index trip_checkins_user on public.trip_checkins (user_id);
alter table public.trip_checkins enable row level security;
create policy "own, friends or trip members read check-ins" on public.trip_checkins for select to authenticated
  using (user_id = (select auth.uid()) or private.are_friends((select auth.uid()), user_id) or private.is_trip_member(trip_id, (select auth.uid())));
create policy "members check in once the day has come" on public.trip_checkins for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid()))
    and exists (select 1 from public.trips x where x.id = trip_id and x.start_date + day <= current_date + 1));
create policy "members change own check-in" on public.trip_checkins for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid()))
    and exists (select 1 from public.trips x where x.id = trip_id and x.start_date + day <= current_date + 1));
