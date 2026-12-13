-- Saved parts of a city's suggestion list (food at a budget level, sights, shops, one interest each), so a new combination of
-- interests only asks Foursquare/Geoapify for what is new. Places only (no personal data). Only the server key can write; reads
-- return a part for 30 days.
create table if not exists private.search_parts (
  city_id text not null check (city_id ~ '^[a-z]{2,20}$'),
  part text not null check (part ~ '^[a-z0-9:]{1,30}$'),
  picks jsonb not null check (jsonb_typeof(picks) = 'array' and jsonb_array_length(picks) between 1 and 40 and pg_column_size(picks) <= 40000),
  at timestamptz not null default now(),
  primary key (city_id, part)
);
revoke all on private.search_parts from public, anon, authenticated;

create or replace function public.search_part_get(c text, k text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select p.picks from private.search_parts p where p.city_id = c and p.part = k and p.at > now() - interval '30 days';
$$;
revoke execute on function public.search_part_get(text, text) from public;
grant execute on function public.search_part_get(text, text) to anon, authenticated;

create or replace function public.search_part_put(k text, c text, part text, v jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.need_server(k);
  if c !~ '^[a-z]{2,20}$' or part !~ '^[a-z0-9:]{1,30}$' or jsonb_typeof(v) <> 'array' or jsonb_array_length(v) not between 1 and 40 or pg_column_size(v) > 40000 then return; end if;
  insert into private.search_parts as x (city_id, part, picks) values (c, part, v)
    on conflict on constraint search_parts_pkey do update set picks = excluded.picks, at = now();
end $$;
revoke execute on function public.search_part_put(text, text, text, jsonb) from public;
grant execute on function public.search_part_put(text, text, text, jsonb) to anon, authenticated;
