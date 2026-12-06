-- Profiles: one per auth user
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 30),
  location text check (char_length(location) <= 60),
  avatar_path text,
  style jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index friendships_addressee on public.friendships (addressee);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  city_id text not null check (city_id ~ '^[a-z]{2,20}$'),
  start_date date not null,
  nights int not null check (nights between 1 and 30),
  people int not null default 1 check (people between 1 and 12),
  prefs jsonb not null default '{}'::jsonb,
  mode text not null default 'transit' check (mode in ('walk','cycle','transit','car')),
  max_km int not null default 6 check (max_km between 1 and 30),
  options jsonb not null default '[]'::jsonb,
  days jsonb,
  guests jsonb not null default '[]'::jsonb,
  saved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trips_owner on public.trips (owner);

create table public.trip_members (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited','joined')),
  primary key (trip_id, user_id)
);
create index trip_members_user on public.trip_members (user_id);

create table public.votes (
  trip_id uuid not null references public.trips(id) on delete cascade,
  option_id text not null check (char_length(option_id) <= 60),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  primary key (trip_id, option_id, user_id)
);
create index votes_user on public.votes (user_id);

-- Helpers (security definer so policies can use them without recursion)
create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f
    where f.status = 'accepted' and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a)));
$$;

create or replace function public.is_trip_member(t uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips where id = t and owner = u)
      or exists (select 1 from public.trip_members where trip_id = t and user_id = u);
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end $$;
create trigger trips_touch before update on public.trips for each row execute function public.touch_updated_at();

-- Create a profile when a user signs up (username comes from sign-up metadata)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, display_name)
  values (new.id, lower(new.raw_user_meta_data->>'username'), coalesce(nullif(new.raw_user_meta_data->>'display_name',''), new.raw_user_meta_data->>'username'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- RPCs that expose only usernames (never full profiles) to non-friends
create or replace function public.username_available(u text) returns boolean
language sql stable security definer set search_path = '' as $$
  select u ~ '^[a-z0-9._]{3,20}$' and not exists (select 1 from public.profiles where username = lower(u));
$$;

create or replace function public.search_users(q text)
returns table (id uuid, username text, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.display_name from public.profiles p
  where auth.uid() is not null and char_length(q) >= 3 and p.id <> auth.uid()
    and p.username like replace(replace(lower(q), '%', ''), '_', '\_') || '%'
  order by p.username limit 10;
$$;

create or replace function public.my_connections()
returns table (friendship_id bigint, user_id uuid, username text, display_name text, status text, incoming boolean)
language sql stable security definer set search_path = '' as $$
  select f.id, p.id, p.username, p.display_name, f.status, f.addressee = auth.uid()
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where auth.uid() in (f.requester, f.addressee);
$$;

-- Row level security
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.votes enable row level security;

create policy "own or friends profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.are_friends((select auth.uid()), id));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "see own friendships" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester, addressee));
create policy "send request" on public.friendships for insert to authenticated
  with check (requester = (select auth.uid()) and status = 'pending');
create policy "accept request" on public.friendships for update to authenticated
  using (addressee = (select auth.uid())) with check (addressee = (select auth.uid()) and status = 'accepted');
create policy "remove friendship" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester, addressee));

create policy "read own, member or friends past trips" on public.trips for select to authenticated
  using (owner = (select auth.uid()) or public.is_trip_member(id, (select auth.uid()))
         or (start_date < current_date and public.are_friends((select auth.uid()), owner)));
create policy "create own trips" on public.trips for insert to authenticated with check (owner = (select auth.uid()));
create policy "owner edits trip" on public.trips for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "owner deletes trip" on public.trips for delete to authenticated using (owner = (select auth.uid()));

create policy "see trip members" on public.trip_members for select to authenticated
  using (public.is_trip_member(trip_id, (select auth.uid())));
create policy "owner invites friends" on public.trip_members for insert to authenticated
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.owner = (select auth.uid()))
              and public.are_friends((select auth.uid()), user_id));
create policy "member joins" on public.trip_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner or self removes" on public.trip_members for delete to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.trips t where t.id = trip_id and t.owner = (select auth.uid())));

create policy "members see votes" on public.votes for select to authenticated
  using (public.is_trip_member(trip_id, (select auth.uid())));
create policy "members vote" on public.votes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_trip_member(trip_id, (select auth.uid())));
create policy "unvote" on public.votes for delete to authenticated using (user_id = (select auth.uid()));

-- Functions: lock down execution
revoke execute on function public.are_friends(uuid, uuid), public.is_trip_member(uuid, uuid), public.handle_new_user(), public.touch_updated_at() from public, anon;
revoke execute on function public.search_users(text), public.my_connections() from public, anon;
grant execute on function public.search_users(text), public.my_connections(), public.are_friends(uuid, uuid), public.is_trip_member(uuid, uuid) to authenticated;
grant execute on function public.username_available(text) to anon, authenticated;

-- Photo storage: private bucket, files under <user id>/public|private|avatar/
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg','image/png','image/gif','image/webp']);

create policy "upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "read own or friends shared photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = (select auth.uid())::text
    or ((storage.foldername(name))[2] in ('public','avatar') and public.are_friends((select auth.uid()), ((storage.foldername(name))[1])::uuid))));
create policy "update own photos" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
