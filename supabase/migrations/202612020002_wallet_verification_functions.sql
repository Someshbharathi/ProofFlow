-- Server-only wallet verification RPCs.
--
-- These functions intentionally accept a ProofFlow user ID because the server
-- authenticates the Supabase session before calling them with its service-role
-- client. The functions are not an authentication boundary for browser clients:
-- execution is revoked from PUBLIC, anon, and authenticated below.

-- The former dashboard version exposed a three-argument consume overload.
-- No application endpoint uses it. Remove that obsolete entry point so callers
-- cannot accidentally follow a separate consume-then-register workflow. No
-- CASCADE is used: PostgreSQL will stop this migration if a database object
-- depends on the old function and requires explicit review.
do $$
begin
  if pg_catalog.to_regprocedure(
       'public.consume_wallet_verification_challenge(uuid,uuid,text)'
     ) is not null then
    execute 'revoke all on function public.consume_wallet_verification_challenge(uuid, uuid, text) from public, anon, authenticated, service_role';
    execute 'drop function public.consume_wallet_verification_challenge(uuid, uuid, text)';
  end if;
end;
$$;

create or replace function public.create_wallet_verification_challenge(
  p_user_id uuid,
  p_wallet_address text,
  p_message text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_recent_challenge_count bigint;
  v_challenge_id uuid;
begin
  if p_user_id is null
     or p_wallet_address is null
     or pg_catalog.char_length(p_wallet_address) not between 32 and 44
     or p_message is null
     or pg_catalog.char_length(p_message) = 0 then
    raise exception using
      errcode = '22023',
      message = 'Invalid wallet verification challenge parameters';
  end if;

  -- Serialize issuance per user so concurrent requests cannot pass the rate
  -- limit together or leave multiple currently valid challenges behind.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  -- Capture wall-clock time only after any advisory-lock wait. Transaction time
  -- (now()) can be stale here and would weaken both the rate limit and expiry.
  v_now := pg_catalog.clock_timestamp();

  if p_expires_at is null
     or p_expires_at <= v_now
     or p_expires_at > v_now + interval '5 minutes' then
    raise exception using
      errcode = '22023',
      message = 'Invalid wallet verification challenge expiry';
  end if;

  select pg_catalog.count(*)
    into v_recent_challenge_count
    from public.wallet_verification_challenges as c
   where c.user_id = p_user_id
     and c.created_at > v_now - interval '10 minutes';

  if v_recent_challenge_count >= 5 then
    raise exception using
      errcode = 'P0001',
      message = 'Wallet verification challenge rate limit exceeded';
  end if;

  -- Invalidate every prior unused challenge before issuing a replacement.
  update public.wallet_verification_challenges as c
     set consumed_at = v_now
   where c.user_id = p_user_id
     and c.consumed_at is null;

  insert into public.wallet_verification_challenges (
    user_id,
    wallet_address,
    message,
    expires_at,
    created_at
  ) values (
    p_user_id,
    p_wallet_address,
    p_message,
    p_expires_at,
    v_now
  )
  returning id into v_challenge_id;

  return v_challenge_id;
end;
$$;

-- Mark one challenge consumed at most once. A false result means the ID,
-- owner, expiry, or unused state did not match; callers must not treat it as
-- successful verification. This standalone operation is not part of the wallet
-- registration flow: the future verification endpoint must call
-- register_verified_wallet only, which consumes and registers atomically.
create or replace function public.consume_wallet_verification_challenge(
  p_challenge_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_consumed_id uuid;
  v_now timestamptz;
begin
  if p_challenge_id is null or p_user_id is null then
    return false;
  end if;

  -- Lock first, then read the wall clock so an expiry check cannot use time
  -- from before a wait on another transaction.
  perform 1
    from public.wallet_verification_challenges as c
   where c.id = p_challenge_id
     and c.user_id = p_user_id
   for update;

  if not found then
    return false;
  end if;

  v_now := pg_catalog.clock_timestamp();

  update public.wallet_verification_challenges as c
     set consumed_at = v_now
   where c.id = p_challenge_id
     and c.user_id = p_user_id
     -- Recheck against wall-clock time at the update itself, immediately
     -- before consuming the challenge.
     and c.expires_at > pg_catalog.clock_timestamp()
     and c.consumed_at is null
  returning c.id into v_consumed_id;

  return v_consumed_id is not null;
end;
$$;

-- Consume the verified challenge and register its wallet in one transaction.
-- The row lock plus guarded update ensures concurrent submissions cannot both
-- consume it. A unique-constraint error from user_wallets is deliberately not
-- caught: PostgreSQL rolls back this function's challenge update with the
-- failed insert, so the transaction does not leave a consumed challenge when
-- registration fails.
create or replace function public.register_verified_wallet(
  p_challenge_id uuid,
  p_user_id uuid,
  p_wallet_address text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_challenge public.wallet_verification_challenges%rowtype;
  v_wallet_id uuid;
  v_now timestamptz;
begin
  if p_challenge_id is null
     or p_user_id is null
     or p_wallet_address is null
     or pg_catalog.char_length(p_wallet_address) not between 32 and 44 then
    raise exception using
      errcode = '22023',
      message = 'Invalid wallet registration parameters';
  end if;

  -- The API must pass the ID of its authenticated Supabase user. This lookup
  -- ties that ID to the issued challenge and prevents cross-user registration.
  select c.*
    into v_challenge
    from public.wallet_verification_challenges as c
   where c.id = p_challenge_id
     and c.user_id = p_user_id
   for update;

  if not found then
    raise exception using
      errcode = 'P0001',
      message = 'Wallet verification challenge not found for user';
  end if;

  -- The row may have been locked after waiting. Use wall-clock time captured
  -- after the lock rather than transaction-start time for this expiry check.
  v_now := pg_catalog.clock_timestamp();

  if v_challenge.wallet_address <> p_wallet_address then
    raise exception using
      errcode = 'P0001',
      message = 'Wallet address does not match verification challenge';
  end if;

  if v_challenge.expires_at <= v_now then
    raise exception using
      errcode = 'P0001',
      message = 'Wallet verification challenge expired';
  end if;

  if v_challenge.consumed_at is not null then
    raise exception using
      errcode = 'P0001',
      message = 'Wallet verification challenge already consumed';
  end if;

  update public.wallet_verification_challenges as c
     set consumed_at = pg_catalog.clock_timestamp()
   where c.id = p_challenge_id
     and c.user_id = p_user_id
     and c.wallet_address = p_wallet_address
     -- This final predicate is intentionally evaluated immediately before
     -- consumption, closing the gap after the earlier diagnostic expiry check.
     and c.expires_at > pg_catalog.clock_timestamp()
     and c.consumed_at is null;

  if not found then
    raise exception using
      errcode = 'P0001',
      message = 'Wallet verification challenge is no longer valid';
  end if;

  insert into public.user_wallets (user_id, wallet_address, network)
  values (p_user_id, p_wallet_address, 'devnet')
  returning id into v_wallet_id;

  return v_wallet_id;
end;
$$;

-- A fixed empty search_path and fully qualified object references above prevent
-- object-shadowing attacks. These SECURITY DEFINER functions are callable only
-- by the trusted server-side service-role client.
revoke all on function public.create_wallet_verification_challenge(uuid, text, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.consume_wallet_verification_challenge(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.register_verified_wallet(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.create_wallet_verification_challenge(uuid, text, text, timestamptz)
  to service_role;
grant execute on function public.consume_wallet_verification_challenge(uuid, uuid)
  to service_role;
grant execute on function public.register_verified_wallet(uuid, uuid, text)
  to service_role;
