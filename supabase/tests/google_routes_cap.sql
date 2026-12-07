-- Run on a scratch Postgres: admin_stubs.sql, the admin migration, the google routes cap migration, then this file.
\set ON_ERROR_STOP 1
do $$ declare ok boolean;
begin
  insert into private.server_keys values ('places', extensions.digest('right-db-key', 'sha256')) on conflict do nothing;
  begin perform public.use_google_server('wrong', 'routes', 2); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'only the server can take Google calls';
  assert public.use_google_server('right-db-key', 'routes', 3) = 3, 'the server gets every leg it asks for';
  assert public.use_google_server('right-db-key', 'routes', 21) = 0 and public.use_google_server('right-db-key', 'routes', 0) = 0, 'silly sizes get none';
  assert public.use_google_server('right-db-key', 'nope', 2) = 0, 'unknown SKU gets none';
  update private.google_uses set n = 8998 where sku = 'routes';
  assert public.use_google_server('right-db-key', 'routes', 3) = 0, 'all or nothing: no partial grant past the cap';
  assert public.use_google_server('right-db-key', 'routes', 2) = 2, 'exactly up to the cap';
  assert public.use_google_server('right-db-key', 'routes', 1) = 0, 'none once the cap is used';
  update private.google_uses set month = month - interval '1 month';
  assert public.use_google_server('right-db-key', 'routes', 4) = 4, 'a new month starts again';
  raise notice 'google routes cap: all passed';
end $$;
