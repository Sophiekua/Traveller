-- A Claude request that brought the member nothing (search failed, no usable answer) is given back.
-- Only the Traveller server can call this (it proves it with the server key), as the member, for their own latest request
-- from the last 10 minutes, so a traveller can't call it directly to get free requests.
create or replace function public.refund_claude(k text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare u uuid := auth.uid(); gone bigint;
begin
  perform private.need_server(k);
  if u is null then return jsonb_build_object('ok', false, 'left', 0); end if;
  perform pg_advisory_xact_lock(hashtext('claude:' || u::text));
  delete from private.claude_uses where id = (
    select c.id from private.claude_uses c where c.user_id = u and c.at > now() - interval '10 minutes' order by c.at desc limit 1)
  returning id into gone;
  return jsonb_build_object('ok', gone is not null, 'left', private.claude_left(u));
end $$;
revoke execute on function public.refund_claude(text) from public, anon;
grant execute on function public.refund_claude(text) to authenticated;
