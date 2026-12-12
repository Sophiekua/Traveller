-- Michelin Guide awards on restaurants: 1-3 stars or Bib Gourmand.
-- An award needs at least one https source link (the Michelin Guide page). award_verified is true when two different websites agree;
-- Michelin-only awards are stored with it false, so they can be upgraded once a second source is added.
create schema if not exists private;
create or replace function private.distinct_hosts(urls text[]) returns int
language sql immutable parallel safe set search_path = '' as $$
  select count(distinct split_part(split_part(u, '://', 2), '/', 1))::int from unnest(urls) u;
$$;

alter table public.places
  add column award text check (award in ('michelin-1','michelin-2','michelin-3','bib')),
  add column award_year smallint check (award_year between 1990 and 2100),
  add column award_sources text[] not null default '{}' check (
    cardinality(award_sources) <= 6
    and array_to_string(award_sources, ' ') ~ '^(https://[^\s<>"'']{4,200}( |$))*$'),
  add column award_verified boolean generated always as (award is not null and private.distinct_hosts(award_sources) >= 2) stored,
  add constraint places_award_needs_food check (award is null or kind = 'food'),
  add constraint places_award_needs_sources check (
    award is null or cardinality(award_sources) >= 1);
