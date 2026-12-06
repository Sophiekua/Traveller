-- Group members ask the trip owner to remove a stop from the itinerary; the owner approves (removes it) or keeps it.
create table public.removal_requests (
  trip_id uuid not null references public.trips(id) on delete cascade,
  item_id text not null check (item_id ~ '^[A-Za-z0-9_.:-]{1,60}$'),
  requested_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trip_id, item_id, requested_by)
);
create index removal_requests_by on public.removal_requests (requested_by);
alter table public.removal_requests enable row level security;
create policy "members see removal requests" on public.removal_requests for select to authenticated
  using (private.is_trip_member(trip_id, (select auth.uid())));
create policy "members ask to remove" on public.removal_requests for insert to authenticated
  with check (requested_by = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())));
create policy "asker or owner clears" on public.removal_requests for delete to authenticated
  using (requested_by = (select auth.uid()) or exists (select 1 from public.trips t where t.id = trip_id and t.owner = (select auth.uid())));

alter table public.notices drop constraint notices_kind_check;
alter table public.notices add constraint notices_kind_check check (kind in ('picked','built','remove'));
