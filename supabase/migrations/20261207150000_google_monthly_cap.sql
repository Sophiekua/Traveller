-- Google Maps Platform calls (Places price look-ups, later Routes) have a free allowance per month for the whole app,
-- and Google's free plan can't set a quota. The server asks use_google() before calling Google; it grants up to `want`
-- calls and never more than the month's cap for that SKU. Only signed-in Plus members can use it.
create table if not exists private.google_caps (
  sku text primary key check (sku ~ '^[a-z_]{2,30}$'),
  monthly int not null check (monthly between 0 and 100000)
);
-- Places Text Search (Enterprise fields): 1,000 free a month; keep 100 spare.
insert into private.google_caps (sku, monthly) values ('places', 900) on conflict (sku) do nothing;

create table if not exists private.google_uses (
  sku text not null references private.google_caps (sku),
  month date not null,
  n int not null default 0,
  primary key (sku, month)
);
revoke all on private.google_caps, private.google_uses from public, anon, authenticated;

create or replace function public.use_google(sku text, want int) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare u uuid := auth.uid(); m date := date_trunc('month', now() at time zone 'utc')::date; cap int; used int; n int;
begin
  if u is null or not private.is_plus(u) or want is null or want < 1 or want > 20 then return 0; end if;
  select c.monthly into cap from private.google_caps c where c.sku = use_google.sku;
  if cap is null then return 0; end if;
  -- One request at a time per SKU, so two uploads at once can't both take the last calls.
  perform pg_advisory_xact_lock(hashtext('google:' || use_google.sku));
  select g.n into used from private.google_uses g where g.sku = use_google.sku and g.month = m;
  n := least(want, cap - coalesce(used, 0));
  if n <= 0 then return 0; end if;
  insert into private.google_uses as g (sku, month, n) values (use_google.sku, m, n)
    on conflict on constraint google_uses_pkey do update set n = g.n + excluded.n;
  return n;
end $$;
revoke execute on function public.use_google(text, int) from public, anon;
grant execute on function public.use_google(text, int) to authenticated;
