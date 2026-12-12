-- Workshops are looked up on a place's own website whenever an activity or workshop enters the shared database
-- (site/api/workshops.js). Remember when each place was last checked so it isn't looked up again for 90 days, and never
-- (Also fixes the https check, whose {4,290} repeat count Postgres rejects, so the old function always failed.)
-- wipe workshops that are already saved just because a later check found none (e.g. the website was down).
alter table public.places add column if not exists workshops_checked_at timestamptz;

-- The places (by name key) that still need a workshop check: activities and workshops only, never eating places.
create or replace function public.places_to_check_workshops(k text, c text, keys text[])
returns table (name_key text, name text, kind text, url text, lat float8, lon float8)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_server(k);
  if c !~ '^[a-z]{2,20}$' or keys is null then return; end if;
  return query select p.name_key, p.name, p.kind, p.url, p.lat, p.lon from public.places p
    where p.city_id = c and p.name_key = any (keys[1:5]) and p.kind in ('activity', 'workshop')
      and (p.workshops_checked_at is null or p.workshops_checked_at < now() - interval '90 days');
end $$;
revoke execute on function public.places_to_check_workshops(text, text, text[]) from public;
grant execute on function public.places_to_check_workshops(text, text, text[]) to anon, authenticated;

create or replace function public.place_set_workshops(k text, c text, key text, w jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare clean jsonb;
begin
  perform private.need_server(k);
  if c !~ '^[a-z]{2,20}$' or key !~ '^[a-z0-9]{1,80}$' or jsonb_typeof(w) <> 'array' then return; end if;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into clean from (
    select jsonb_strip_nulls(jsonb_build_object('name', left(e->>'name', 80),
      'url', case when (e->>'url') ~ '^https://[^\s<>"'']+$' and char_length(e->>'url') <= 290 then e->>'url' end)) as x
    from jsonb_array_elements(w) e
    where jsonb_typeof(e) = 'object' and char_length(coalesce(e->>'name', '')) between 2 and 80 and (e->>'name') !~ '[<>]'
    limit 12) s;
  update public.places set workshops = case when jsonb_array_length(clean) > 0 then clean else workshops end,
    workshops_checked_at = now() where city_id = c and name_key = key and kind in ('activity', 'workshop');
end $$;
revoke execute on function public.place_set_workshops(text, text, text, jsonb) from public;
grant execute on function public.place_set_workshops(text, text, text, jsonb) to anon, authenticated;
