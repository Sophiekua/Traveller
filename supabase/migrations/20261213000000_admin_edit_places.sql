-- Admin > Activities: find activity and workshop cards and fix their text. Admins only (private.need_admin) and every value is
-- checked again here, whatever the page sends. Name key, kind, location and who added a place are never changed.
create or replace function public.admin_places(q text default '')
returns table (id bigint, city_id text, name text, kind text, area text, cost text, note text, url text, vibes text[], listed boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return query
    select p.id, p.city_id, p.name, p.kind, p.area, p.cost, p.note, p.url, p.vibes, p.listed
    from public.places p
    where p.kind in ('activity', 'workshop')
      and (coalesce(btrim(q), '') = '' or position(lower(left(btrim(q), 60)) in lower(p.name || ' ' || coalesce(p.area, '') || ' ' || p.city_id)) > 0)
    order by p.city_id, p.name limit 100;
end $$;

create or replace function public.admin_update_place(p bigint, n text, a text default null, c text default null, t text default null,
  u text default null, v text[] default '{}', l boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  n := btrim(coalesce(n, '')); a := nullif(btrim(coalesce(a, '')), ''); c := nullif(btrim(coalesce(c, '')), '');
  t := nullif(btrim(coalesce(t, '')), ''); u := nullif(btrim(coalesce(u, '')), ''); v := coalesce(v, '{}');
  if char_length(n) not between 1 and 80 then raise exception 'Keep the name to 1 to 80 characters.' using errcode = '23514'; end if;
  if char_length(a) > 60 then raise exception 'Keep the area to 60 characters.' using errcode = '23514'; end if;
  if char_length(c) > 30 then raise exception 'Keep the cost to 30 characters.' using errcode = '23514'; end if;
  if char_length(t) > 120 then raise exception 'Keep the note to 120 characters.' using errcode = '23514'; end if;
  if u is not null and not (u ~ '^https://[^\s<>"'']+$' and char_length(u) <= 298) then raise exception 'Use a full https:// link, or leave it blank.' using errcode = '23514'; end if;
  if cardinality(v) > 8 or array_to_string(v, ',') !~ '^[A-Za-z &,-]{0,200}$' then raise exception 'Use up to 8 vibes of letters, spaces, & and -.' using errcode = '23514'; end if;
  update public.places set name = n, area = a, cost = c, note = t, url = u, vibes = v, listed = coalesce(l, false)
    where id = p and kind in ('activity', 'workshop');
  if not found then raise exception 'That activity no longer exists.' using errcode = 'P0001'; end if;
end $$;

revoke execute on function public.admin_places(text), public.admin_update_place(bigint, text, text, text, text, text, text[], boolean) from public, anon;
grant execute on function public.admin_places(text), public.admin_update_place(bigint, text, text, text, text, text, text[], boolean) to authenticated;
