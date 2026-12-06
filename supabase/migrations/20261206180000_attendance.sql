-- Who is going to each stop on an itinerary. Members of the trip see everyone's answers and set only their own.
create table public.attendance (
  trip_id uuid not null references public.trips(id) on delete cascade,
  item_id text not null check (char_length(item_id) <= 60),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  going boolean not null,
  primary key (trip_id, item_id, user_id)
);
create index attendance_user on public.attendance (user_id);
alter table public.attendance enable row level security;
create policy "members see attendance" on public.attendance for select to authenticated
  using (private.is_trip_member(trip_id, (select auth.uid())));
create policy "members answer for themselves" on public.attendance for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())));
create policy "members change their answer" on public.attendance for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())));
create policy "members clear their answer" on public.attendance for delete to authenticated using (user_id = (select auth.uid()));
