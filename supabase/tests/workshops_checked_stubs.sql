-- Stand-in for private.need_server, as in push_stubs.sql (run after stubs.sql).
create table if not exists private.server_keys (name text primary key, hash bytea not null);
create function private.need_server(k text) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if k is null or not exists (select 1 from private.server_keys s where s.name = 'places' and s.hash = extensions.digest(k, 'sha256')) then
    raise exception 'Only the Traveller server can do this' using errcode = '42501';
  end if;
end $$;
