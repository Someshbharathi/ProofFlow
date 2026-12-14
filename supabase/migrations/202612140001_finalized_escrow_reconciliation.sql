-- Atomic accounting-index writes after the application has independently
-- verified a successful finalized transaction and current on-chain account.
-- This function is service_role-only and does not authorize or submit a chain
-- transaction. The chain remains the financial settlement authority.

create function public.reconcile_finalized_project_escrow_transaction(
  p_project_id uuid,
  p_transaction_signature text,
  p_transaction_type text,
  p_amount_lamports numeric,
  p_milestone_index smallint,
  p_escrow_address text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_client uuid;
  assigned_freelancer uuid;
  active_assignment_count bigint;
  source_milestone_count bigint;
  verified_client_wallet text;
  verified_freelancer_wallet text;
  client_wallet_count bigint;
  freelancer_wallet_count bigint;
  project_state text;
  escrow_row public.project_escrows%rowtype;
  escrow_milestone record;
  source_milestone record;
  transaction_id uuid;
  escrow_was_created boolean := false;
  existing_transaction public.project_escrow_transactions%rowtype;
  total_lamports numeric := 0;
  remaining_lamports numeric;
  line_lamports numeric;
  transaction_key text;
begin
  if p_project_id is null
     or p_transaction_signature is null
     or pg_catalog.char_length(p_transaction_signature) not between 64 and 88
     or p_escrow_address is null
     or pg_catalog.char_length(p_escrow_address) not between 32 and 44
     or p_transaction_type is null
     or p_transaction_type not in ('initialization', 'deposit', 'release')
     or p_amount_lamports is null
     or p_amount_lamports <> pg_catalog.trunc(p_amount_lamports)
     or p_amount_lamports < 0
     or p_amount_lamports > 18446744073709551615
     or ((p_transaction_type = 'initialization') <> (p_amount_lamports = 0))
     or ((p_transaction_type = 'release') <> (p_milestone_index is not null))
     or (p_milestone_index is not null and p_milestone_index not between 0 and 31) then
    raise exception 'Invalid finalized escrow transaction fields';
  end if;

  select p.client_id, p.status into project_client, project_state
    from public.projects p where p.id = p_project_id for update;
  if not found or project_state <> 'in_progress' then
    raise exception 'Project is not eligible for escrow reconciliation';
  end if;
  select pg_catalog.count(*), (pg_catalog.array_agg(m.freelancer_id))[1]
    into active_assignment_count, assigned_freelancer
    from public.project_memberships m
   where m.project_id = p_project_id and m.client_id = project_client and m.status = 'active';
  if active_assignment_count <> 1 or assigned_freelancer is null or assigned_freelancer = project_client then
    raise exception 'Project must have exactly one active Freelancer assignment';
  end if;
  if not exists (select 1 from public.profiles p where p.id = project_client and p.role = 'client' and p.role_confirmed)
     or not exists (select 1 from public.profiles p where p.id = assigned_freelancer and p.role = 'freelancer' and p.role_confirmed) then
    raise exception 'Escrow participants must have confirmed Client and Freelancer profiles';
  end if;
  select pg_catalog.count(*), pg_catalog.min(w.wallet_address)
    into client_wallet_count, verified_client_wallet
    from public.user_wallets w where w.user_id = project_client and w.network = 'devnet' and w.verified_at is not null;
  select pg_catalog.count(*), pg_catalog.min(w.wallet_address)
    into freelancer_wallet_count, verified_freelancer_wallet
    from public.user_wallets w where w.user_id = assigned_freelancer and w.network = 'devnet' and w.verified_at is not null;
  if client_wallet_count <> 1 or freelancer_wallet_count <> 1
     or verified_client_wallet = verified_freelancer_wallet then
    raise exception 'Each participant must have one distinct verified Devnet wallet';
  end if;

  if p_transaction_type = 'initialization' then
    select e.* into escrow_row from public.project_escrows e where e.project_id = p_project_id for update;
    if found then
      if escrow_row.escrow_address <> p_escrow_address
         or escrow_row.client_id <> project_client or escrow_row.freelancer_id <> assigned_freelancer
         or escrow_row.client_wallet_address <> verified_client_wallet
         or escrow_row.freelancer_wallet_address <> verified_freelancer_wallet then
        raise exception 'Existing escrow identity does not match the project';
      end if;
    else
      select pg_catalog.count(*) into source_milestone_count
        from public.project_milestones m where m.project_id = p_project_id;
      if source_milestone_count < 1 or source_milestone_count > 32 then
        raise exception 'Project milestone count is not supported';
      end if;
      for source_milestone in
        select m.id, m.amount, m.sequence_number from public.project_milestones m
         where m.project_id = p_project_id order by m.sequence_number
      loop
        if source_milestone.amount <= 0 or source_milestone.amount * 1000000000 <> pg_catalog.trunc(source_milestone.amount * 1000000000) then
          raise exception 'Milestone amount must resolve to whole lamports';
        end if;
        total_lamports := total_lamports + source_milestone.amount * 1000000000;
        if total_lamports > 18446744073709551615 then raise exception 'Milestone total exceeds the u64 limit'; end if;
      end loop;
      insert into public.project_escrows (
        project_id, client_id, freelancer_id, client_wallet_address, freelancer_wallet_address,
        escrow_address, total_allocated_lamports
      ) values (
        p_project_id, project_client, assigned_freelancer, verified_client_wallet,
        verified_freelancer_wallet, p_escrow_address, total_lamports
      ) returning * into escrow_row;
      escrow_was_created := true;
      for source_milestone in
        select m.id, m.amount, m.sequence_number from public.project_milestones m
         where m.project_id = p_project_id order by m.sequence_number
      loop
        insert into public.project_escrow_milestones (
          escrow_id, project_id, milestone_id, onchain_index, allocated_lamports
        ) values (
          escrow_row.id, p_project_id, source_milestone.id,
          (select pg_catalog.count(*) - 1 from public.project_milestones prior
            where prior.project_id = p_project_id and prior.sequence_number <= source_milestone.sequence_number),
          source_milestone.amount * 1000000000
        );
      end loop;
    end if;
  else
    select e.* into escrow_row from public.project_escrows e where e.project_id = p_project_id for update;
    if not found or escrow_row.escrow_address <> p_escrow_address
       or escrow_row.client_id <> project_client or escrow_row.freelancer_id <> assigned_freelancer
       or escrow_row.client_wallet_address <> verified_client_wallet
       or escrow_row.freelancer_wallet_address <> verified_freelancer_wallet then
      raise exception 'Existing escrow identity does not match the project';
    end if;
  end if;

  transaction_key := p_transaction_type || ':' || p_transaction_signature;
  select t.* into existing_transaction from public.project_escrow_transactions t
   where t.transaction_signature = p_transaction_signature
      or (t.escrow_id = escrow_row.id and t.idempotency_key = transaction_key)
   for update;
  if found then
    if existing_transaction.escrow_id = escrow_row.id
       and existing_transaction.project_id = p_project_id
       and existing_transaction.transaction_signature = p_transaction_signature
       and existing_transaction.transaction_type = p_transaction_type
       and existing_transaction.amount_lamports = p_amount_lamports
       and existing_transaction.milestone_index is not distinct from p_milestone_index
       and existing_transaction.confirmation_status = 'finalized' then
      return existing_transaction.id;
    end if;
    raise exception 'Transaction signature or idempotency key conflicts with an existing record';
  end if;
  if p_transaction_type = 'initialization' and not escrow_was_created then
    raise exception 'Project already has a recorded escrow';
  end if;

  insert into public.project_escrow_transactions (
    escrow_id, project_id, transaction_signature, transaction_type,
    amount_lamports, milestone_index, confirmation_status, idempotency_key
  ) values (
    escrow_row.id, p_project_id, p_transaction_signature, p_transaction_type,
    p_amount_lamports, p_milestone_index, 'submitted', transaction_key
  ) returning id into transaction_id;

  if p_transaction_type = 'deposit' then
    remaining_lamports := p_amount_lamports;
    for escrow_milestone in
      select em.id, em.allocated_lamports - em.funded_lamports as available
        from public.project_escrow_milestones em
       where em.escrow_id = escrow_row.id order by em.onchain_index for update
    loop
      exit when remaining_lamports = 0;
      line_lamports := pg_catalog.least(remaining_lamports, escrow_milestone.available);
      if line_lamports > 0 then
        insert into public.project_escrow_transaction_allocations(transaction_id, escrow_id, escrow_milestone_id, amount_lamports)
          values (transaction_id, escrow_row.id, escrow_milestone.id, line_lamports);
        remaining_lamports := remaining_lamports - line_lamports;
      end if;
    end loop;
    if remaining_lamports <> 0 then raise exception 'Deposit exceeds the remaining escrow allocation'; end if;
  elsif p_transaction_type = 'release' then
    select em.* into escrow_milestone from public.project_escrow_milestones em
     where em.escrow_id = escrow_row.id and em.onchain_index = p_milestone_index for update;
    if not found or escrow_milestone.allocated_lamports <> p_amount_lamports
       or escrow_milestone.funded_lamports <> p_amount_lamports
       or escrow_milestone.released_lamports <> 0 then
      raise exception 'Release must match one fully funded, unreleased milestone';
    end if;
    insert into public.project_escrow_transaction_allocations(transaction_id, escrow_id, escrow_milestone_id, amount_lamports)
      values (transaction_id, escrow_row.id, escrow_milestone.id, p_amount_lamports);
  end if;

  update public.project_escrow_transactions t set confirmation_status = 'finalized'
   where t.id = transaction_id;
  return transaction_id;
end;
$$;

revoke all on function public.reconcile_finalized_project_escrow_transaction(uuid, text, text, numeric, smallint, text)
  from public, anon, authenticated;
grant execute on function public.reconcile_finalized_project_escrow_transaction(uuid, text, text, numeric, smallint, text)
  to service_role;

notify pgrst, 'reload schema';
