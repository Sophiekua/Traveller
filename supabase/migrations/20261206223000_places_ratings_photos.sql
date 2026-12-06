-- Shared places database: one row per real place in a city. Everyone signed in sees the average rating
-- and the photos travellers chose to make public ("everyone"). Individual ratings stay private.
create table public.places (
  id bigint generated always as identity primary key,
  city_id text not null check (city_id ~ '^[a-z]{2,20}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  name_key text not null check (name_key ~ '^[a-z0-9]{1,80}$'),
  kind text not null check (kind in ('food','sight','nature','activity','workshop','shopping','beauty')),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  added_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (city_id, name_key)
);
create index places_added_by on public.places (added_by);
alter table public.places enable row level security;
create policy "signed in users see places" on public.places for select to authenticated using (true);
create policy "add places as yourself" on public.places for insert to authenticated with check (added_by = (select auth.uid()));

create table public.place_ratings (
  place_id bigint not null references public.places (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
create index place_ratings_user on public.place_ratings (user_id);
alter table public.place_ratings enable row level security;
create policy "see own ratings" on public.place_ratings for select to authenticated using (user_id = (select auth.uid()));
create policy "rate as yourself" on public.place_ratings for insert to authenticated with check (user_id = (select auth.uid()));
create policy "change own ratings" on public.place_ratings for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "remove own ratings" on public.place_ratings for delete to authenticated using (user_id = (select auth.uid()));

-- Public photos: the file must be in the uploader's own "everyone" folder.
create table public.place_photos (
  id bigint generated always as identity primary key,
  place_id bigint not null references public.places (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  path text not null unique,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  check (path ~ ('^' || user_id::text || '/everyone/[A-Za-z0-9-]{1,64}\.(jpg|jpeg|png|gif|webp)$'))
);
create index place_photos_place on public.place_photos (place_id, created_at desc);
create index place_photos_user on public.place_photos (user_id);
alter table public.place_photos enable row level security;
create policy "see shown photos and own" on public.place_photos for select to authenticated using (not hidden or user_id = (select auth.uid()));
create policy "share own photos" on public.place_photos for insert to authenticated with check (user_id = (select auth.uid()) and not hidden);
create policy "remove own photos" on public.place_photos for delete to authenticated using (user_id = (select auth.uid()));

-- Reports: a photo is hidden once 3 different people report it.
create table public.photo_reports (
  photo_id bigint not null references public.place_photos (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (photo_id, user_id)
);
create index photo_reports_user on public.photo_reports (user_id);
alter table public.photo_reports enable row level security;
create policy "report as yourself" on public.photo_reports for insert to authenticated with check (user_id = (select auth.uid()));
create policy "see own reports" on public.photo_reports for select to authenticated using (user_id = (select auth.uid()));

create or replace function private.hide_reported_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.photo_reports where photo_id = new.photo_id) >= 3 then
    update public.place_photos set hidden = true where id = new.photo_id;
  end if;
  return new;
end $$;
create trigger photo_reports_hide after insert on public.photo_reports for each row execute function private.hide_reported_photo();

-- At most 30 public photos and 200 new places per person per day, to slow down spam.
create or replace function private.limit_place_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'place_photos' and (select count(*) from public.place_photos where user_id = new.user_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'You have shared a lot of photos today. Try again tomorrow.';
  end if;
  if tg_table_name = 'places' and (select count(*) from public.places where added_by = new.added_by and created_at > now() - interval '1 day') >= 200 then
    raise exception 'You have added a lot of places today. Try again tomorrow.';
  end if;
  return new;
end $$;
create trigger place_photos_limit before insert on public.place_photos for each row execute function private.limit_place_rows();
create trigger places_limit before insert on public.places for each row execute function private.limit_place_rows();
revoke execute on function private.hide_reported_photo() from public, anon, authenticated;
revoke execute on function private.limit_place_rows() from public, anon, authenticated;

-- What a city's cards show: average rating, number of ratings, and up to 10 recent public photos per place.
create or replace function public.place_info(c text)
returns table (name_key text, rating numeric, ratings int, photos jsonb)
language sql stable security definer set search_path = '' as $$
  select p.name_key,
         (select round(avg(r.rating), 1) from public.place_ratings r where r.place_id = p.id),
         (select count(*)::int from public.place_ratings r where r.place_id = p.id),
         coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'path', x.path) order by x.created_at desc)
                   from (select ph.id, ph.path, ph.created_at from public.place_photos ph where ph.place_id = p.id and not ph.hidden order by ph.created_at desc limit 10) x), '[]'::jsonb)
  from public.places p
  where auth.uid() is not null and p.city_id = c;
$$;
revoke execute on function public.place_info(text) from public, anon;
grant execute on function public.place_info(text) to authenticated;

-- Anyone signed in can read photos in an "everyone" folder.
create policy "signed in users read everyone photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[2] = 'everyone');
