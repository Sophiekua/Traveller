-- Group members can add the fixed "rest" stops (Back to accommodation, Stay in accommodation, Free time, Visiting family)
-- with the + button, like the organiser. The server builds the stop, so a member can pick a kind, a day and a place,
-- but cannot change what a stop is. Adding or removing real places stays with the organiser.
create or replace function public.member_add_rest(t uuid, day int, kind text, lat double precision, lon double precision)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old jsonb; nm text; n int := 1; result jsonb;
begin
  if not exists (select 1 from public.trips x where x.id = t and x.owner = auth.uid())
     and not exists (select 1 from public.trip_members m where m.trip_id = t and m.user_id = auth.uid() and m.status = 'joined') then
    raise exception 'Only people in this trip can add stops';
  end if;
  nm := case kind when 'back' then 'Back to accommodation' when 'stay' then 'Stay in accommodation' when 'free' then 'Free time' when 'family' then 'Visiting family' end;
  if nm is null or lat is null or lon is null or lat not between -90 and 90 or lon not between -180 and 180 then raise exception 'That stop is not valid'; end if;
  select days into old from public.trips where id = t for update;
  if old is null or jsonb_typeof(old) <> 'array' or day is null or day < 0 or day >= jsonb_array_length(old) then raise exception 'That stop is not valid'; end if;
  while exists (select 1 from jsonb_array_elements(old) d, jsonb_array_elements(d) e where e->>'id' = 'rest-' || kind || '-' || n) loop n := n + 1; end loop;
  select jsonb_agg(case when q.dn - 1 = day then q.d || jsonb_build_array(jsonb_build_object('id', 'rest-' || kind || '-' || n, 'name', nm, 'kind', 'rest', 'rest', true, 'lat', lat, 'lon', lon)) else q.d end order by q.dn)
    into result from jsonb_array_elements(old) with ordinality q(d, dn);
  update public.trips set days = result, updated_at = now() where id = t;
  return result;
end $$;
revoke execute on function public.member_add_rest(uuid, int, text, double precision, double precision) from public, anon;
grant execute on function public.member_add_rest(uuid, int, text, double precision, double precision) to authenticated;
