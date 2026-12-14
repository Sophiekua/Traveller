-- Group members can add spots and change timings; everyone else in the group is told what changed.
-- Members still cannot delete: member_edit_days refuses any save that drops a stop (the organiser approves removals).
-- Run this once in the Supabase SQL editor.

-- 1. Alerts can say what changed.
alter table public.notices add column if not exists detail text check (detail is null or char_length(detail) <= 300);
alter table public.notices drop constraint notices_kind_check;
alter table public.notices add constraint notices_kind_check check (kind in ('picked','built','remove','updated','left','edited'));

-- Repeat 'edited' alerts that are still unread are merged: the new detail is added to the end (kept to 300 characters).
create or replace function private.notice_once() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'edited' then
    update public.notices set created_at = now(), detail = left(coalesce(detail, '') || case when detail is null then '' else '; ' end || coalesce(new.detail, ''), 300)
      where user_id = new.user_id and actor = new.actor and trip_id = new.trip_id and kind = new.kind and read_at is null;
  else
    update public.notices set created_at = now()
      where user_id = new.user_id and actor = new.actor and trip_id = new.trip_id and kind = new.kind and read_at is null;
  end if;
  if found then return null; end if;
  return new;
end $$;
revoke all on function private.notice_once() from public, anon, authenticated;

-- 2. Members add stops or move them, never remove or rewrite one.
create or replace function public.member_edit_days(t uuid, d jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old jsonb; it jsonb; o jsonb;
begin
  if not exists (select 1 from public.trips x where x.id = t and x.owner = auth.uid())
     and not exists (select 1 from public.trip_members m where m.trip_id = t and m.user_id = auth.uid() and m.status = 'joined') then
    raise exception 'Only people in this trip can edit its itinerary';
  end if;
  if d is null or jsonb_typeof(d) <> 'array' or jsonb_array_length(d) > 31 or pg_column_size(d) > 200000 then raise exception 'That itinerary is not valid'; end if;
  select days into old from public.trips where id = t for update;
  if old is null or jsonb_array_length(old) <> jsonb_array_length(d) then raise exception 'The itinerary changed. Reload to see the latest.'; end if;
  if exists (select 1 from jsonb_array_elements(d) x where jsonb_typeof(x) <> 'array') then raise exception 'That itinerary is not valid'; end if;
  -- No duplicates.
  if (select count(*) from jsonb_array_elements(d) a, jsonb_array_elements(a) e) <> (select count(distinct e->>'id') from jsonb_array_elements(d) a, jsonb_array_elements(a) e) then
    raise exception 'That itinerary is not valid';
  end if;
  -- Nothing removed.
  if exists (select 1 from jsonb_array_elements(old) a, jsonb_array_elements(a) e
             where not exists (select 1 from jsonb_array_elements(d) b, jsonb_array_elements(b) f where f->>'id' = e->>'id')) then
    raise exception 'Ask the organiser to remove stops';
  end if;
  for it in select e from jsonb_array_elements(d) a, jsonb_array_elements(a) e loop
    select e into o from jsonb_array_elements(old) a, jsonb_array_elements(a) e where e->>'id' = it->>'id' limit 1;
    if o is null then
      -- A new stop: checked here, the server never trusts the page.
      if coalesce(it->>'id', '') !~ '^[A-Za-z0-9_.:-]{1,80}$' or char_length(coalesce(it->>'name', '')) not between 1 and 120
         or it->>'kind' not in ('food','sight','nature','activity','workshop','shopping','beauty')
         or jsonb_typeof(it->'lat') <> 'number' or jsonb_typeof(it->'lon') <> 'number'
         or (it->>'lat')::float not between -90 and 90 or (it->>'lon')::float not between -180 and 180 then
        raise exception 'That stop is not valid';
      end if;
    elsif (o->'name', o->'kind', o->'lat', o->'lon') is distinct from (it->'name', it->'kind', it->'lat', it->'lon') then
      raise exception 'Members can’t change a stop’s details';
    end if;
  end loop;
  update public.trips set days = d, updated_at = now() where id = t;
  return d;
end $$;
revoke execute on function public.member_edit_days(uuid, jsonb) from public, anon;
grant execute on function public.member_edit_days(uuid, jsonb) to authenticated;

-- 3. Members change timings (day hours and stop times). Day locks stay with the organiser.
create or replace function public.member_set_times(t uuid, tm jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cur jsonb; keep jsonb; k text; v jsonb; n int;
begin
  if not exists (select 1 from public.trips x where x.id = t and x.owner = auth.uid())
     and not exists (select 1 from public.trip_members m where m.trip_id = t and m.user_id = auth.uid() and m.status = 'joined') then
    raise exception 'Only people in this trip can change its timings';
  end if;
  if tm is null or jsonb_typeof(tm) <> 'object' or pg_column_size(tm) > 40000 then raise exception 'Those timings are not valid'; end if;
  if jsonb_typeof(coalesce(tm->'d', '{}')) <> 'object' or jsonb_typeof(coalesce(tm->'i', '{}')) <> 'object' then raise exception 'Those timings are not valid'; end if;
  select jsonb_array_length(days) into n from public.trips where id = t;
  for k, v in select * from jsonb_each(coalesce(tm->'d', '{}')) loop
    if k !~ '^[0-9]{1,2}$' or k::int >= n or jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 2
       or jsonb_typeof(v->0) <> 'number' or jsonb_typeof(v->1) <> 'number'
       or (v->>0)::int not between 0 and 1439 or (v->>1)::int not between 0 and 1439 or (v->>0)::int >= (v->>1)::int then
      raise exception 'Those timings are not valid';
    end if;
  end loop;
  for k, v in select * from jsonb_each(coalesce(tm->'i', '{}')) loop
    if k !~ '^[A-Za-z0-9_-]{1,80}$' or jsonb_typeof(v) <> 'object'
       or (v ? 'at' and (jsonb_typeof(v->'at') <> 'number' or (v->>'at')::int not between 0 and 1439))
       or (v ? 'dur' and (jsonb_typeof(v->'dur') <> 'number' or (v->>'dur')::int not between 15 and 720)) then
      raise exception 'Those timings are not valid';
    end if;
  end loop;
  select prefs into cur from public.trips where id = t for update;
  keep := coalesce(cur->'times'->'k', 'null'::jsonb);
  tm := jsonb_build_object('d', coalesce(tm->'d', '{}'), 'i', coalesce(tm->'i', '{}'));
  if keep <> 'null'::jsonb then tm := tm || jsonb_build_object('k', keep); end if;
  update public.trips set prefs = coalesce(cur, '{}'::jsonb) || jsonb_build_object('times', tm), updated_at = now() where id = t;
  return tm;
end $$;
revoke execute on function public.member_set_times(uuid, jsonb) from public, anon;
grant execute on function public.member_set_times(uuid, jsonb) to authenticated;
