-- Saved opening hours are permanent. Only rows with no hours expire (90 days) and get looked up again, and the automatic
-- lookup (place_details_put) can no longer replace or blank hours that are already saved. Admin tools (places audit,
-- admin place edits) write the table directly, so an admin can still overwrite them.
create or replace function public.place_details_get(c text, k text) returns table (hours text, website text, phone text)
language sql stable security definer set search_path = '' as $$
  select d.hours, d.website, d.phone from private.place_details d
  where d.city_id = c and d.name_key = k and (d.hours <> '' or d.at > now() - interval '90 days');
$$;
revoke execute on function public.place_details_get(text, text) from public;
grant execute on function public.place_details_get(text, text) to anon, authenticated;

create or replace function public.place_details_put(k text, c text, key text, d jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare h text := coalesce(d->>'hours', ''); w text := coalesce(d->>'website', ''); ph text := coalesce(d->>'phone', '');
begin
  perform private.need_server(k);
  if c !~ '^[a-z]{2,20}$' or key !~ '^[a-z0-9]{1,80}$' or jsonb_typeof(d) <> 'object' then return; end if;
  if char_length(h) > 300 or h ~ '[<>]' then h := ''; end if;
  if w <> '' and (w !~ '^https://[^\s<>"'']{4,}$' or char_length(w) > 308) then w := ''; end if;
  if ph <> '' and ph !~ '^[+0-9 ()-]{5,25}$' then ph := ''; end if;
  insert into private.place_details as x (city_id, name_key, hours, website, phone) values (c, key, h, w, ph)
    on conflict on constraint place_details_pkey do update
      set hours = case when x.hours <> '' then x.hours else excluded.hours end,
          website = excluded.website, phone = excluded.phone, at = now();
end $$;
revoke execute on function public.place_details_put(text, text, text, jsonb) from public;
grant execute on function public.place_details_put(text, text, text, jsonb) to anon, authenticated;
