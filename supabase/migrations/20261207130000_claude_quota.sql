-- Claude requests for Traveller Plus: 40 per member per calendar month (UTC), to keep the Claude bill inside the budget.
-- The server calls use_claude() with the traveller's own sign-in before every Claude request; it can only count that traveller.
create table if not exists private.claude_uses (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists claude_uses_user_at on private.claude_uses (user_id, at);
revoke all on private.claude_uses from public, anon, authenticated;

create or replace function private.claude_left(u uuid) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, 40 - (select count(*) from private.claude_uses c where c.user_id = u and c.at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'))::int;
$$;
revoke execute on function private.claude_left(uuid) from public, anon, authenticated;

create or replace function public.use_claude() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare u uuid := auth.uid(); n int;
begin
  if u is null or not private.is_plus(u) then return jsonb_build_object('ok', false, 'reason', 'plus_only', 'left', 0); end if;
  -- One at a time per traveller, so two requests at once can't both take the last one.
  perform pg_advisory_xact_lock(hashtext('claude:' || u::text));
  n := private.claude_left(u);
  if n <= 0 then return jsonb_build_object('ok', false, 'reason', 'month_cap', 'left', 0); end if;
  delete from private.claude_uses where user_id = u and at < now() - interval '62 days';
  insert into private.claude_uses (user_id) values (u);
  return jsonb_build_object('ok', true, 'left', n - 1);
end $$;
revoke execute on function public.use_claude() from public, anon;
grant execute on function public.use_claude() to authenticated;

-- The plan also says how many Claude requests are left this month.
create or replace function public.my_plan() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('paid', private.is_plus(auth.uid()), 'status', s.status, 'renews', s.period_end,
                            'ends', coalesce(s.cancel_at_period_end, false), 'customer', s.customer_id is not null,
                            'claude_left', private.claude_left(auth.uid()))
  from (select 1) one left join private.subscriptions s on s.user_id = auth.uid();
$$;
