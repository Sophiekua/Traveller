-- Fix: the shared rate-limit trigger read new.user_id on places (which has no user_id), so every new place failed
-- (adding to the database, and rating or sharing a photo of a place not yet in it). Check the table first.
create or replace function private.limit_place_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'place_photos' then
    if (select count(*) from public.place_photos where user_id = new.user_id and created_at > now() - interval '1 day') >= 30 then
      raise exception 'You have shared a lot of photos today. Try again tomorrow.';
    end if;
  elsif tg_table_name = 'places' then
    if (select count(*) from public.places where added_by = new.added_by and created_at > now() - interval '1 day') >= 200 then
      raise exception 'You have added a lot of places today. Try again tomorrow.';
    end if;
  end if;
  return new;
end $$;
