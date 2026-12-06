-- Any joined member can save a rebuilt itinerary (days only) after the group's options or votes change.
-- The owner's other trip settings stay owner-only. 'sig' records which votes the itinerary was built from.
create or replace function public.member_set_days(t uuid, d jsonb, sig text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.trip_members m where m.trip_id = t and m.user_id = auth.uid() and m.status = 'joined')
     and not exists (select 1 from public.trips x where x.id = t and x.owner = auth.uid()) then
    raise exception 'Only people in this trip can update its itinerary';
  end if;
  if d is null or jsonb_typeof(d) <> 'array' or jsonb_array_length(d) > 31 or pg_column_size(d) > 200000 then
    raise exception 'That itinerary is not valid';
  end if;
  if sig !~ '^[a-z0-9]{1,16}$' then raise exception 'That itinerary is not valid'; end if;
  update public.trips set days = d, prefs = prefs || jsonb_build_object('sig', sig), updated_at = now() where id = t;
end $$;
revoke execute on function public.member_set_days(uuid, jsonb, text) from public, anon;
grant execute on function public.member_set_days(uuid, jsonb, text) to authenticated;

-- New notices: the itinerary was rebuilt ('updated'), and someone left the group ('left').
alter table public.notices drop constraint notices_kind_check;
alter table public.notices add constraint notices_kind_check check (kind in ('picked','built','remove','updated','left'));
