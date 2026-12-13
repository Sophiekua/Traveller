-- Remember a member's language and currency across devices (was browser-only).
-- Both optional; the app falls back to the browser's language and the trip's currency.
alter table public.profiles
  add column if not exists lang text check (lang is null or lang ~ '^[a-z]{2,3}(-[A-Za-z]{2,4})?$'),
  add column if not exists currency text check (currency is null or currency ~ '^[A-Z]{3}$');
