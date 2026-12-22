-- Service-only, short-lived pseudonymous counters. No raw email or IP is stored.
create table proofready_private.magic_link_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default clock_timestamp(),
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$')
);
alter table proofready_private.magic_link_requests enable row level security;
revoke all on proofready_private.magic_link_requests from public, anon, authenticated;
grant select, insert, delete on proofready_private.magic_link_requests to service_role;
create index magic_link_requests_email on proofready_private.magic_link_requests(email_hash, created_at);
create index magic_link_requests_ip on proofready_private.magic_link_requests(ip_hash, created_at);
create index magic_link_requests_expiry on proofready_private.magic_link_requests(created_at);

create function public.consume_magic_link_budget(email_digest text, ip_digest text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare email_lock bigint; ip_lock bigint; request_time timestamptz;
begin
  if email_digest is null or ip_digest is null or email_digest !~ '^[0-9a-f]{64}$'
    or ip_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_rate_limit_key' using errcode = '22023';
  end if;
  -- Lazy expiry: remove old hashes on every limiter call, including denied calls.
  delete from proofready_private.magic_link_requests
    where created_at <= clock_timestamp() - interval '1 hour';
  email_lock := hashtextextended('magic-link-email:' || email_digest, 0);
  ip_lock := hashtextextended('magic-link-ip:' || ip_digest, 0);
  -- Stable global order prevents deadlocks; both budgets are consumed atomically.
  perform pg_advisory_xact_lock(least(email_lock, ip_lock));
  perform pg_advisory_xact_lock(greatest(email_lock, ip_lock));
  request_time := clock_timestamp();
  if (select count(*) from proofready_private.magic_link_requests
      where email_hash = email_digest and created_at > request_time - interval '15 minutes') >= 3
    or (select count(*) from proofready_private.magic_link_requests
      where ip_hash = ip_digest and created_at > request_time - interval '1 hour') >= 10 then
    return false;
  end if;
  insert into proofready_private.magic_link_requests(created_at, email_hash, ip_hash)
    values (request_time, email_digest, ip_digest);
  return true;
end $$;
revoke all on function public.consume_magic_link_budget(text, text) from public, anon, authenticated;
grant execute on function public.consume_magic_link_budget(text, text) to service_role;
