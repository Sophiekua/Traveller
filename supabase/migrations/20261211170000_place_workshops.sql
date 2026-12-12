-- A place can run several workshops. They are stored under the place as a short list of {name, url} (at most 12, https links
-- only), so every traveller can tick the ones they want. Only the Traveller server writes them (Claude looks them up).
alter table public.places add column if not exists workshops jsonb not null default '[]'::jsonb;
do $$ begin
  alter table public.places add constraint places_workshops_ok check (
    jsonb_typeof(workshops) = 'array' and jsonb_array_length(workshops) <= 12 and pg_column_size(workshops) <= 4000);
exception when duplicate_object then null; end $$;

create or replace function public.place_set_workshops(k text, c text, key text, w jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare clean jsonb;
begin
  perform private.need_server(k);
  if c !~ '^[a-z]{2,20}$' or key !~ '^[a-z0-9]{1,80}$' or jsonb_typeof(w) <> 'array' then return; end if;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into clean from (
    select jsonb_strip_nulls(jsonb_build_object('name', left(e->>'name', 80),
      'url', case when (e->>'url') ~ '^https://[^\s<>"'']{4,290}$' then e->>'url' end)) as x
    from jsonb_array_elements(w) e
    where jsonb_typeof(e) = 'object' and char_length(coalesce(e->>'name', '')) between 2 and 80 and (e->>'name') !~ '[<>]'
    limit 12) s;
  update public.places set workshops = clean where city_id = c and name_key = key;
end $$;
revoke execute on function public.place_set_workshops(text, text, text, jsonb) from public;
grant execute on function public.place_set_workshops(text, text, text, jsonb) to anon, authenticated;
