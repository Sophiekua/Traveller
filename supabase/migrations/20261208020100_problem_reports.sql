-- "Report a problem": signed-in travellers report wrong place info or site problems; admins work through them on admin.html.
-- Travellers can add reports and read their own, nothing else. Admins read and update every report only through the
-- admin_* functions below, which check private.am_admin() themselves (from 20261207110000_admin.sql).
-- A trigger caps each account at 5 reports an hour and 20 a day, and drops exact repeats, so the form can't be used to spam.
create table if not exists public.problem_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('place', 'site')),
  category text not null check (case kind
    when 'place' then category in ('wrong_details', 'wrong_location', 'closed', 'wrong_price', 'offensive', 'other')
    when 'site' then category in ('bug', 'display', 'access', 'idea', 'other') end),
  details text not null check (char_length(details) between 5 and 1000),
  place_id text check (char_length(place_id) <= 80),
  place_name text check (char_length(place_name) <= 120),
  page text check (char_length(page) <= 200),
  ua text check (char_length(ua) <= 300),
  status text not null default 'new' check (status in ('new', 'in_progress', 'resolved')),
  admin_note text check (char_length(admin_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (kind = 'place' or (place_id is null and place_name is null))
);
create index if not exists problem_reports_reporter on public.problem_reports (reporter, created_at desc);
create index if not exists problem_reports_status on public.problem_reports (status, created_at desc);

alter table public.problem_reports enable row level security;
drop policy if exists "read my reports" on public.problem_reports;
create policy "read my reports" on public.problem_reports for select to authenticated using (reporter = (select auth.uid()));
drop policy if exists "send a report" on public.problem_reports;
create policy "send a report" on public.problem_reports for insert to authenticated with check (reporter = (select auth.uid()));

-- Travellers may only fill in the report itself; status, notes and who handled it are for admins.
revoke all on public.problem_reports from public, anon, authenticated;
grant select on public.problem_reports to authenticated;
grant insert (kind, category, details, place_id, place_name, page, ua) on public.problem_reports to authenticated;

create or replace function private.report_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to send a report' using errcode = '42501'; end if;
  new.reporter := auth.uid(); new.status := 'new'; new.admin_note := null; new.updated_by := null;
  new.created_at := now(); new.updated_at := now();
  new.details := btrim(new.details);
  -- One at a time per account, so two quick taps can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('report:' || new.reporter::text, 0));
  if exists (select 1 from public.problem_reports r where r.reporter = new.reporter and r.details = new.details
             and r.created_at > now() - interval '1 day') then
    raise exception 'Already sent. We have this report.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.problem_reports r where r.reporter = new.reporter and r.created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.problem_reports r where r.reporter = new.reporter and r.created_at > now() - interval '1 day') >= 20 then
    raise exception 'Too many reports. Try again later.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function private.report_guard() from public, anon, authenticated;
drop trigger if exists problem_reports_guard on public.problem_reports;
create trigger problem_reports_guard before insert on public.problem_reports for each row execute function private.report_guard();

-- Admin: how many reports are in each status (for the tab badge).
create or replace function public.admin_report_counts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return jsonb_build_object(
    'new', (select count(*) from public.problem_reports where status = 'new'),
    'in_progress', (select count(*) from public.problem_reports where status = 'in_progress'),
    'resolved', (select count(*) from public.problem_reports where status = 'resolved'));
end $$;

-- Admin: reports, newest first. f is 'open' (new and in progress), 'all', or one status.
create or replace function public.admin_reports(f text default 'open')
returns table (id bigint, kind text, category text, details text, place_id text, place_name text, page text, ua text,
               status text, admin_note text, created_at timestamptz, updated_at timestamptz, username text, display_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_admin();
  return query
    select r.id, r.kind, r.category, r.details, r.place_id, r.place_name, r.page, r.ua, r.status, r.admin_note,
           r.created_at, r.updated_at, p.username, p.display_name
    from public.problem_reports r left join public.profiles p on p.id = r.reporter
    where case coalesce(f, 'open') when 'all' then true when 'open' then r.status <> 'resolved' else r.status = f end
    order by r.created_at desc limit 300;
end $$;

-- Admin: move a report along and, optionally, leave a note. A null note keeps the one already there.
create or replace function public.admin_set_report(r bigint, s text, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if s not in ('new', 'in_progress', 'resolved') then raise exception 'Not a report status' using errcode = '23514'; end if;
  update public.problem_reports set status = s, admin_note = coalesce(nullif(btrim(left(note, 500)), ''), admin_note),
    updated_at = now(), updated_by = auth.uid() where id = r;
  if not found then raise exception 'That report no longer exists.' using errcode = 'P0001'; end if;
end $$;

revoke execute on function public.admin_report_counts(), public.admin_reports(text), public.admin_set_report(bigint, text, text) from public, anon;
grant execute on function public.admin_report_counts(), public.admin_reports(text), public.admin_set_report(bigint, text, text) to authenticated;
