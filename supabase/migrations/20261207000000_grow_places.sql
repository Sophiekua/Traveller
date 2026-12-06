-- "Help us grow our database": travellers add places once; suggestions come from these first.
alter table public.places
  add column url text check (url ~ '^https://[^\s<>"'']{1,290}$'),
  add column cost text check (char_length(cost) <= 30),
  add column note text check (char_length(note) <= 120),
  add column area text check (char_length(area) <= 60),
  add column vibes text[] not null default '{}' check (cardinality(vibes) <= 8 and array_to_string(vibes, ',') ~ '^[A-Za-z &,-]{0,200}$'),
  add column listed boolean not null default false,
  add column checked text not null default 'traveller' check (checked in ('traveller','claude'));
create index places_listed on public.places (city_id) where listed;

-- Adds a place, or fills in what an existing one is missing (details are written once, never overwritten).
-- 20 a day per person. Returns the place id and whether it was new.
create or replace function public.contribute_place(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pid bigint; was boolean;
begin
  if me is null then raise exception 'Sign in to add places'; end if;
  if (select count(*) from public.places where added_by = me and listed and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You’ve added 20 places today. Thanks! Try again tomorrow.';
  end if;
  select id into pid from public.places where city_id = p->>'city_id' and name_key = p->>'name_key';
  was := pid is null;
  if was then
    insert into public.places (city_id, name, name_key, kind, lat, lon, added_by, url, cost, note, area, vibes, listed, checked)
    values (p->>'city_id', p->>'name', p->>'name_key', p->>'kind', (p->>'lat')::float8, (p->>'lon')::float8, me,
      nullif(p->>'url', ''), nullif(p->>'cost', ''), nullif(p->>'note', ''), nullif(p->>'area', ''),
      coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(p->'vibes', '[]'::jsonb)) v), '{}'), true,
      case when p->>'checked' = 'claude' then 'claude' else 'traveller' end)
    returning id into pid;
  else
    update public.places x set listed = true,
      url = coalesce(x.url, nullif(p->>'url', '')), cost = coalesce(x.cost, nullif(p->>'cost', '')),
      note = coalesce(x.note, nullif(p->>'note', '')), area = coalesce(x.area, nullif(p->>'area', '')),
      vibes = case when cardinality(x.vibes) = 0 then coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(p->'vibes', '[]'::jsonb)) v), '{}') else x.vibes end
    where x.id = pid;
  end if;
  return jsonb_build_object('id', pid, 'added', was);
end $$;
revoke execute on function public.contribute_place(jsonb) from public, anon;
grant execute on function public.contribute_place(jsonb) to authenticated;
