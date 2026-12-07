-- Google Routes for public transport times and lines (/api/route). Google's free plan can't set a quota, so the database
-- keeps count, as it does for Places (20261207150000_google_monthly_cap.sql). Travel times are asked for by anyone
-- viewing an itinerary, not only Plus members, so the server asks with its own key instead of a member's sign-in.
-- Safe to run before or after the Places migration: the tables are created only if they aren't there yet.
create table if not exists private.google_caps (
  sku text primary key check (sku ~ '^[a-z_]{2,30}$'),
  monthly int not null check (monthly between 0 and 100000)
);
create table if not exists private.google_uses (
  sku text not null references private.google_caps (sku),
  month date not null,
  n int not null default 0,
  primary key (sku, month)
);
revoke all on private.google_caps, private.google_uses from public, anon, authenticated;

-- Compute Routes Essentials: 10,000 free calls a month (one call per transit leg); keep 1,000 spare.
insert into private.google_caps (sku, monthly) values ('routes', 9000) on conflict (sku) do nothing;

-- Grants all `want` calls or none, so a day's route is never half Google and half estimate.
create or replace function public.use_google_server(k text, sku text, want int) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare m date := date_trunc('month', now() at time zone 'utc')::date; cap int; used int;
begin
  perform private.need_server(k);
  if want is null or want < 1 or want > 20 then return 0; end if;
  select c.monthly into cap from private.google_caps c where c.sku = use_google_server.sku;
  if cap is null then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('google:' || use_google_server.sku));
  select g.n into used from private.google_uses g where g.sku = use_google_server.sku and g.month = m;
  if coalesce(used, 0) + want > cap then return 0; end if;
  insert into private.google_uses as g (sku, month, n) values (use_google_server.sku, m, want)
    on conflict on constraint google_uses_pkey do update set n = g.n + excluded.n;
  return want;
end $$;
revoke execute on function public.use_google_server(text, text, int) from public;
grant execute on function public.use_google_server(text, text, int) to anon, authenticated;
