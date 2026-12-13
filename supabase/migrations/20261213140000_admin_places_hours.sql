-- Admin > Places: also show each place's saved opening hours and the website found by the details lookup (read only).
drop function if exists public.admin_places(text);
create function public.admin_places(q text default '')
returns table (id bigint, city_id text, name text, kind text, area text, cost text, note text, url text, vibes text[], listed boolean, hours text, found_website text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return query
    select p.id, p.city_id, p.name, p.kind, p.area, p.cost, p.note, p.url, p.vibes, p.listed, coalesce(d.hours, ''), coalesce(d.website, '')
    from public.places p
    left join private.place_details d on d.city_id = p.city_id and d.name_key = p.name_key
    where (coalesce(btrim(q), '') = '' or position(lower(left(btrim(q), 60)) in lower(p.name || ' ' || coalesce(p.area, '') || ' ' || p.city_id)) > 0)
    order by p.city_id, p.name limit 100;
end $$;
revoke execute on function public.admin_places(text) from public, anon;
grant execute on function public.admin_places(text) to authenticated;
