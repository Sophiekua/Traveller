-- Opening hours for places that open twice a day (lunch and dinner service) are often longer than 120 characters,
-- and were being thrown away, so cards showed no times. Allow up to 300. Nothing else changes.
alter table private.place_details drop constraint if exists place_details_hours_check;
alter table private.place_details add constraint place_details_hours_check check (char_length(hours) <= 300 and hours !~ '[<>]');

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
    on conflict on constraint place_details_pkey do update set hours = excluded.hours, website = excluded.website, phone = excluded.phone, at = now();
end $$;
revoke execute on function public.place_details_put(text, text, text, jsonb) from public;
grant execute on function public.place_details_put(text, text, text, jsonb) to anon, authenticated;
