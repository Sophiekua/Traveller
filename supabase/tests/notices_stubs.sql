-- The notices table as the earlier migrations leave it (after stubs.sql).
create table public.notices (
  id bigint generated always as identity primary key,
  user_id uuid not null, actor uuid not null default auth.uid(), trip_id uuid not null,
  kind text not null check (kind in ('picked','built','remove','updated','left')),
  created_at timestamptz not null default now(), read_at timestamptz);
create index notices_user on public.notices (user_id, read_at);
alter table public.notices enable row level security;
grant select, insert, update, delete on public.notices to authenticated;
grant select, update on auth.cur to authenticated; grant usage on schema auth, private to authenticated;
grant select on public.trips, public.trip_members to authenticated;
create policy "read own notices" on public.notices for select to authenticated using (user_id = (select auth.uid()));
create policy "members notify members" on public.notices for insert to authenticated
  with check (actor = (select auth.uid()) and user_id <> actor and private.is_trip_member(trip_id, (select auth.uid())) and private.is_trip_member(trip_id, user_id));
create policy "mark own notices read" on public.notices for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
