-- Restaurant prices from Google Maps, shared by every trip, so each place is looked up at most once in 180 days.
-- An empty cost means "Google has no price", so that place isn't asked again either. Only the Traveller server writes here.
create table if not exists private.google_prices (
  city_id text not null check (city_id ~ '^[a-z]{2,20}$'),
  name_key text not null check (name_key ~ '^[a-z0-9]{1,80}$'),
  cost text not null default '' check (char_length(cost) <= 30 and cost !~ '[<>]'),
  at timestamptz not null default now(),
  primary key (city_id, name_key)
);
revoke all on private.google_prices from public, anon, authenticated;

-- Signed-in travellers read the cache for their trip's places.
create or replace function public.google_prices_get(c text, keys text[]) returns table (name_key text, cost text)
language sql stable security definer set search_path = '' as $$
  select g.name_key, g.cost from private.google_prices g
  where auth.uid() is not null and g.city_id = c and g.name_key = any (keys[1:40]) and g.at > now() - interval '180 days';
$$;
revoke execute on function public.google_prices_get(text, text[]) from public, anon;
grant execute on function public.google_prices_get(text, text[]) to authenticated;

-- The server saves what Google said (checked with the server key). A real price also fills the shared place's empty cost.
create or replace function public.google_prices_put(k text, c text, rows jsonb) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  perform private.need_server(k);
  if c !~ '^[a-z]{2,20}$' or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 20 then return 0; end if;
  with r as (
    select x->>'name_key' as name_key, left(coalesce(x->>'cost', ''), 30) as cost from jsonb_array_elements(rows) x
    where x->>'name_key' ~ '^[a-z0-9]{1,80}$' and coalesce(x->>'cost', '') !~ '[<>]'
  ), up as (
    insert into private.google_prices as g (city_id, name_key, cost) select c, r.name_key, r.cost from r
    on conflict on constraint google_prices_pkey do update set cost = excluded.cost, at = now() returning 1
  ) select count(*) into n from up;
  update public.places p set cost = r.cost
    from (select x->>'name_key' as name_key, left(x->>'cost', 30) as cost from jsonb_array_elements(rows) x) r
    where p.city_id = c and p.name_key = r.name_key and p.cost is null and coalesce(r.cost, '') <> '' and r.cost !~ '[<>]';
  return n;
end $$;
revoke execute on function public.google_prices_put(text, text, jsonb) from public, anon;
grant execute on function public.google_prices_put(text, text, jsonb) to authenticated;
