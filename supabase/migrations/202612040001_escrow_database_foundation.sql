-- ProofFlow escrow database foundation. This migration is for manual review and
-- application. It records server-confirmed identity and chain observations; the
-- Solana program remains authoritative for balances and settlement.
--
-- Apply exactly once through the Supabase migration runner inside a transaction.
-- Plain CREATE statements intentionally fail on pre-existing objects instead of
-- silently accepting an incompatible schema. If a manual, non-transactional run
-- stops partway, do not rerun this file: inspect the migration history and catalog,
-- verify no escrow rows were committed, then restore the pre-migration snapshot or
-- prepare a reviewed repair migration. Do not drop partially created tables if
-- they contain records.

create table public.project_escrows (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete restrict,
  client_id uuid not null references auth.users(id) on delete restrict,
  freelancer_id uuid not null references auth.users(id) on delete restrict,
  client_wallet_address text not null check (char_length(client_wallet_address) between 32 and 44),
  freelancer_wallet_address text not null check (char_length(freelancer_wallet_address) between 32 and 44),
  network text not null default 'devnet' check (network = 'devnet'),
  program_id text not null default '9g9oKTmG9QdeEPgmHGKkjm6RW1vt5Bc1uvAzqDH79suE'
    check (program_id = '9g9oKTmG9QdeEPgmHGKkjm6RW1vt5Bc1uvAzqDH79suE'),
  escrow_address text not null check (char_length(escrow_address) between 32 and 44),
  lifecycle_status text not null default 'pending_initialization' check (lifecycle_status in (
    'pending_initialization', 'initialized', 'partially_funded', 'funded',
    'partially_released', 'completed', 'cancellation_pending', 'refund_pending',
    'refunded', 'failed'
  )),
  total_allocated_lamports numeric not null
    check (total_allocated_lamports = pg_catalog.trunc(total_allocated_lamports)
      and total_allocated_lamports > 0 and total_allocated_lamports <= 18446744073709551615),
  total_deposited_lamports numeric not null default 0
    check (total_deposited_lamports = pg_catalog.trunc(total_deposited_lamports)
      and total_deposited_lamports >= 0 and total_deposited_lamports <= 18446744073709551615),
  total_released_lamports numeric not null default 0
    check (total_released_lamports = pg_catalog.trunc(total_released_lamports)
      and total_released_lamports >= 0 and total_released_lamports <= 18446744073709551615),
  total_refunded_lamports numeric not null default 0
    check (total_refunded_lamports = pg_catalog.trunc(total_refunded_lamports)
      and total_refunded_lamports >= 0 and total_refunded_lamports <= 18446744073709551615),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_escrows_distinct_participants check (client_id <> freelancer_id),
  constraint project_escrows_wallets_distinct check (client_wallet_address <> freelancer_wallet_address),
  constraint project_escrows_address_unique unique (network, program_id, escrow_address),
  constraint project_escrows_id_project_unique unique (id, project_id),
  constraint project_escrows_accounting_bounds check (
    total_released_lamports + total_refunded_lamports <= total_deposited_lamports
    and total_deposited_lamports <= total_allocated_lamports
  )
);

-- Defense in depth for trusted writes: the stored identity snapshot must still
-- match the project's current Client, its one active Freelancer assignment, and
-- each participant's verified Devnet wallet at the time the escrow is created.
create function public.validate_project_escrow_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_client uuid;
  assigned_freelancer uuid;
  active_count integer;
  source_milestone_count integer;
begin
  select p.client_id into project_client
    from public.projects p
   where p.id = new.project_id and p.status = 'in_progress'
   for update;
  if not found or project_client <> new.client_id then
    raise exception 'Escrow Client must own an in-progress project';
  end if;
  select count(*) into source_milestone_count
    from public.project_milestones m where m.project_id = new.project_id;
  if source_milestone_count < 1 or source_milestone_count > 32 then
    raise exception 'Projects with more than 32 milestones are not eligible for escrow';
  end if;
  if not exists (
    select 1 from public.profiles p where p.id = new.client_id and p.role = 'client' and p.role_confirmed
  ) or not exists (
    select 1 from public.profiles p where p.id = new.freelancer_id and p.role = 'freelancer' and p.role_confirmed
  ) then
    raise exception 'Escrow participants must have confirmed Client and Freelancer profiles';
  end if;
  select count(*) into active_count
    from public.project_memberships m
   where m.project_id = new.project_id and m.client_id = new.client_id and m.status = 'active';
  select m.freelancer_id into assigned_freelancer
    from public.project_memberships m
   where m.project_id = new.project_id and m.client_id = new.client_id and m.status = 'active'
   order by m.id limit 1;
  if active_count <> 1 or assigned_freelancer <> new.freelancer_id then
    raise exception 'Escrow Freelancer must match the active project assignment';
  end if;
  if not exists (
    select 1 from public.user_wallets w
     where w.user_id = new.client_id and w.wallet_address = new.client_wallet_address
       and w.network = 'devnet' and w.verified_at is not null
  ) or not exists (
    select 1 from public.user_wallets w
     where w.user_id = new.freelancer_id and w.wallet_address = new.freelancer_wallet_address
       and w.network = 'devnet' and w.verified_at is not null
  ) then
    raise exception 'Escrow wallet snapshot must match both verified Devnet wallets';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_project_escrow_identity() from public, anon, authenticated, service_role;
create trigger project_escrows_validate_identity
  before insert or update of project_id, client_id, freelancer_id, client_wallet_address, freelancer_wallet_address
  on public.project_escrows
  for each row execute function public.validate_project_escrow_identity();

-- The composite unique key lets the escrow milestone FK enforce that its
-- referenced ProofFlow milestone belongs to the same project.
alter table public.project_milestones
  add constraint project_milestones_id_project_unique unique (id, project_id);

create table public.project_escrow_milestones (
  id uuid primary key default gen_random_uuid(),
  escrow_id uuid not null,
  project_id uuid not null,
  milestone_id uuid not null,
  onchain_index smallint not null check (onchain_index between 0 and 31),
  allocated_lamports numeric not null
    check (allocated_lamports = pg_catalog.trunc(allocated_lamports)
      and allocated_lamports > 0 and allocated_lamports <= 18446744073709551615),
  funded_lamports numeric not null default 0
    check (funded_lamports = pg_catalog.trunc(funded_lamports)
      and funded_lamports >= 0 and funded_lamports <= 18446744073709551615),
  released_lamports numeric not null default 0
    check (released_lamports = pg_catalog.trunc(released_lamports)
      and released_lamports >= 0 and released_lamports <= 18446744073709551615),
  refunded_lamports numeric not null default 0
    check (refunded_lamports = pg_catalog.trunc(refunded_lamports)
      and refunded_lamports >= 0 and refunded_lamports <= 18446744073709551615),
  payment_status text not null default 'pending' check (payment_status in (
    'pending', 'partially_funded', 'funded', 'released', 'partially_refunded', 'refunded'
  )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_escrow_milestones_escrow_project_fk
    foreign key (escrow_id, project_id) references public.project_escrows(id, project_id) on delete restrict,
  constraint project_escrow_milestones_source_project_fk
    foreign key (milestone_id, project_id) references public.project_milestones(id, project_id) on delete restrict,
  constraint project_escrow_milestones_one_per_source unique (milestone_id),
  constraint project_escrow_milestones_index_unique unique (escrow_id, onchain_index),
  constraint project_escrow_milestones_id_escrow_unique unique (id, escrow_id),
  constraint project_escrow_milestones_accounting_bounds check (
    funded_lamports <= allocated_lamports
    and released_lamports + refunded_lamports <= funded_lamports
    and (released_lamports = 0 or released_lamports = allocated_lamports)
  )
);

create table public.project_escrow_transactions (
  id uuid primary key default gen_random_uuid(),
  escrow_id uuid not null references public.project_escrows(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  transaction_signature text not null check (char_length(transaction_signature) between 64 and 88),
  transaction_type text not null check (transaction_type in ('initialization', 'deposit', 'release', 'refund')),
  amount_lamports numeric not null
    check (amount_lamports = pg_catalog.trunc(amount_lamports)
      and amount_lamports >= 0 and amount_lamports <= 18446744073709551615
      and ((transaction_type = 'initialization' and amount_lamports = 0)
        or (transaction_type <> 'initialization' and amount_lamports > 0))),
  milestone_index smallint check (milestone_index between 0 and 31),
  confirmation_status text not null default 'submitted'
    check (confirmation_status in ('submitted', 'confirmed', 'finalized', 'failed')),
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_escrow_transactions_escrow_project_fk
    foreign key (escrow_id, project_id) references public.project_escrows(id, project_id) on delete restrict,
  constraint project_escrow_transactions_id_escrow_unique unique (id, escrow_id),
  constraint project_escrow_transactions_signature_unique unique (transaction_signature),
  constraint project_escrow_transactions_idempotency_unique unique (escrow_id, idempotency_key),
  constraint project_escrow_transactions_finalized_at_check check (
    (confirmation_status = 'finalized') = (finalized_at is not null)
  ),
  constraint project_escrow_transactions_milestone_type_check check (
    (transaction_type = 'release') = (milestone_index is not null)
  )
);

-- A single chain transaction may fund or refund portions of several milestones.
-- These attribution rows allow per-milestone reconciliation without treating
-- the app database as the authority for on-chain settlement. Unique conflicts
-- are replay-safe (they cannot duplicate a row); callers must load and compare
-- the existing row before treating a retried insert as already completed.
create table public.project_escrow_transaction_allocations (
  transaction_id uuid not null,
  escrow_id uuid not null,
  escrow_milestone_id uuid not null,
  amount_lamports numeric not null
    check (amount_lamports = pg_catalog.trunc(amount_lamports)
      and amount_lamports > 0 and amount_lamports <= 18446744073709551615),
  created_at timestamptz not null default now(),
  primary key (transaction_id, escrow_milestone_id),
  constraint project_escrow_tx_allocations_transaction_fk
    foreign key (transaction_id, escrow_id)
    references public.project_escrow_transactions(id, escrow_id) on delete restrict,
  constraint project_escrow_tx_allocations_milestone_fk
    foreign key (escrow_milestone_id, escrow_id)
    references public.project_escrow_milestones(id, escrow_id) on delete restrict
);

create unique index project_escrow_transactions_one_initialization_idx
  on public.project_escrow_transactions(escrow_id)
  where transaction_type = 'initialization' and confirmation_status <> 'failed';

-- Serialize every transaction state transition on both its transaction row and
-- escrow row. An allocation writer takes the same locks in the same order.
-- Initialization has no allocation lines; deposits may be split across
-- milestones; releases are one full milestone; refunds may span milestones.
create function public.guard_project_escrow_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allocation_count bigint;
  allocation_total numeric;
  source_count bigint;
  escrow_milestone_count bigint;
  escrow_allocation_total numeric;
  escrow_allocation numeric;
  source_milestone record;
  settlement_line record;
  finalized_deposits numeric;
  other_settlements numeric;
begin
  if tg_op = 'INSERT' then
    if new.confirmation_status not in ('submitted', 'confirmed') then
      raise exception 'New escrow transactions must begin submitted or confirmed';
    end if;
    return new;
  end if;

  if old.confirmation_status in ('finalized', 'failed') then
    raise exception 'Finalized or failed escrow transactions are immutable';
  end if;
  if new.escrow_id is distinct from old.escrow_id
     or new.project_id is distinct from old.project_id
     or new.transaction_signature is distinct from old.transaction_signature
     or new.transaction_type is distinct from old.transaction_type
     or new.amount_lamports is distinct from old.amount_lamports
     or new.milestone_index is distinct from old.milestone_index
     or new.idempotency_key is distinct from old.idempotency_key then
    raise exception 'Escrow transaction identity and amount are immutable';
  end if;
  if old.confirmation_status = 'submitted'
     and new.confirmation_status not in ('submitted', 'confirmed', 'finalized', 'failed') then
    raise exception 'Invalid escrow transaction status transition';
  end if;
  if old.confirmation_status = 'confirmed'
     and new.confirmation_status not in ('confirmed', 'finalized', 'failed') then
    raise exception 'Invalid escrow transaction status transition';
  end if;

  perform e.id from public.project_escrows e where e.id = new.escrow_id for update;
  if not found then raise exception 'Escrow transaction parent was not found'; end if;

  if new.confirmation_status = 'finalized' then
    if new.transaction_type <> 'initialization' and not exists (
      select 1 from public.project_escrow_transactions initialization
       where initialization.escrow_id = new.escrow_id
         and initialization.transaction_type = 'initialization'
         and initialization.confirmation_status = 'finalized'
    ) then
      raise exception 'Escrow initialization must be finalized before deposits, releases, or refunds';
    end if;

    select count(*), coalesce(sum(a.amount_lamports), 0)
      into allocation_count, allocation_total
      from public.project_escrow_transaction_allocations a
     where a.transaction_id = new.id;

    if new.transaction_type = 'initialization' then
      if allocation_count <> 0 or new.amount_lamports <> 0 then
        raise exception 'Initialization transactions must have zero amount and no milestone allocations';
      end if;
      select count(*) into source_count from public.project_milestones m where m.project_id = new.project_id;
      select count(*), coalesce(sum(em.allocated_lamports), 0)
        into escrow_milestone_count, escrow_allocation_total
        from public.project_escrow_milestones em where em.escrow_id = new.escrow_id;
      select e.total_allocated_lamports into escrow_allocation
        from public.project_escrows e where e.id = new.escrow_id;
      if source_count < 1 or source_count > 32
         or escrow_milestone_count <> source_count
         or escrow_allocation_total <> escrow_allocation then
        raise exception 'Escrow milestones must map every project milestone and match the escrow allocation';
      end if;
      for source_milestone in
        select m.id, m.sequence_number, m.amount
          from public.project_milestones m
         where m.project_id = new.project_id
         order by m.sequence_number
      loop
        if not exists (
          select 1 from public.project_escrow_milestones em
           where em.escrow_id = new.escrow_id
             and em.milestone_id = source_milestone.id
             and em.onchain_index = (
               select count(*) - 1 from public.project_milestones prior
                where prior.project_id = new.project_id
                  and prior.sequence_number <= source_milestone.sequence_number
             )
             and em.allocated_lamports = source_milestone.amount * 1000000000
        ) then
          raise exception 'Escrow milestone order and lamport allocation must match the project definition';
        end if;
      end loop;
    else
      if allocation_count < 1 or allocation_total <> new.amount_lamports then
        raise exception 'Finalized escrow transaction allocations must equal the transaction amount';
      end if;
      if new.transaction_type = 'release' then
        if allocation_count <> 1 or not exists (
          select 1
            from public.project_escrow_transaction_allocations a
            join public.project_escrow_milestones em on em.id = a.escrow_milestone_id
           where a.transaction_id = new.id
             and em.onchain_index = new.milestone_index
             and a.amount_lamports = em.allocated_lamports
             and em.funded_lamports = em.allocated_lamports
        ) then
          raise exception 'A release must settle one fully funded milestone at its full allocation';
        end if;
      end if;
      if new.transaction_type in ('release', 'refund') then
        for settlement_line in
          select a.escrow_milestone_id, sum(a.amount_lamports) as line_amount
            from public.project_escrow_transaction_allocations a
           where a.transaction_id = new.id
           group by a.escrow_milestone_id
        loop
          select coalesce(sum(a.amount_lamports), 0)
            into finalized_deposits
            from public.project_escrow_transaction_allocations a
            join public.project_escrow_transactions t on t.id = a.transaction_id
           where a.escrow_milestone_id = settlement_line.escrow_milestone_id
             and t.transaction_type = 'deposit'
             and t.confirmation_status = 'finalized';
          select coalesce(sum(a.amount_lamports), 0)
            into other_settlements
            from public.project_escrow_transaction_allocations a
            join public.project_escrow_transactions t on t.id = a.transaction_id
           where a.escrow_milestone_id = settlement_line.escrow_milestone_id
             and t.transaction_type in ('release', 'refund')
             and t.confirmation_status in ('submitted', 'confirmed', 'finalized')
             and t.id <> new.id;
          if other_settlements + settlement_line.line_amount > finalized_deposits then
            raise exception 'Release or refund exceeds finalized funds assigned to its milestone';
          end if;
        end loop;
      end if;
    end if;

    new.finalized_at := pg_catalog.clock_timestamp();
  else
    new.finalized_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_project_escrow_transaction() from public, anon, authenticated, service_role;
create trigger project_escrow_transactions_guard_state
  before insert or update on public.project_escrow_transactions
  for each row execute function public.guard_project_escrow_transaction();

-- Lock order: transaction row, then escrow row. The escrow lock serializes
-- allocations from different transactions that compete for the same milestone.
create function public.guard_project_escrow_transaction_allocation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  transaction_id_value uuid;
  excluded_milestone_id uuid;
  transaction_escrow_id uuid;
  transaction_type_value text;
  transaction_amount numeric;
  transaction_milestone_index smallint;
  transaction_status text;
  allocation_total numeric;
  allocation_count bigint;
  milestone_allocation numeric;
  milestone_index_value smallint;
  reserved_deposits numeric;
  finalized_deposits numeric;
  reserved_settlements numeric;
begin
  if tg_op = 'UPDATE' and (
       new.transaction_id is distinct from old.transaction_id
       or new.escrow_id is distinct from old.escrow_id
       or new.escrow_milestone_id is distinct from old.escrow_milestone_id
     ) then
    raise exception 'Escrow transaction allocation identity is immutable';
  end if;
  transaction_id_value := case when tg_op = 'DELETE' then old.transaction_id else new.transaction_id end;
  if tg_op in ('UPDATE', 'DELETE') then excluded_milestone_id := old.escrow_milestone_id; end if;

  select t.escrow_id, t.transaction_type, t.amount_lamports, t.milestone_index, t.confirmation_status
    into transaction_escrow_id, transaction_type_value, transaction_amount,
         transaction_milestone_index, transaction_status
    from public.project_escrow_transactions t
   where t.id = transaction_id_value
   for update;
  if not found then raise exception 'Escrow transaction was not found'; end if;
  if transaction_status in ('finalized', 'failed') then
    raise exception 'Allocations for finalized or failed transactions are immutable';
  end if;
  if tg_op <> 'DELETE' and new.escrow_id <> transaction_escrow_id then
    raise exception 'Allocation escrow does not match its transaction';
  end if;
  perform e.id from public.project_escrows e where e.id = transaction_escrow_id for update;
  if not found then raise exception 'Escrow was not found'; end if;

  if transaction_type_value = 'initialization' then
    raise exception 'Initialization transactions cannot have milestone allocations';
  end if;
  select coalesce(sum(a.amount_lamports), 0), count(*)
    into allocation_total, allocation_count
    from public.project_escrow_transaction_allocations a
   where a.transaction_id = transaction_id_value
     and (excluded_milestone_id is null or a.escrow_milestone_id <> excluded_milestone_id);
  if tg_op <> 'DELETE' then
    allocation_total := allocation_total + new.amount_lamports;
    allocation_count := allocation_count + 1;
  end if;
  if allocation_total > transaction_amount then
    raise exception 'Milestone allocations cannot exceed the transaction amount';
  end if;
  if transaction_type_value = 'release' and tg_op <> 'DELETE' then
    if allocation_count > 1 or new.escrow_milestone_id is null or new.amount_lamports <> transaction_amount then
      raise exception 'A release must allocate its full transaction amount to one milestone';
    end if;
  end if;

  if tg_op <> 'DELETE' then
    select em.allocated_lamports, em.onchain_index
      into milestone_allocation, milestone_index_value
      from public.project_escrow_milestones em
     where em.id = new.escrow_milestone_id and em.escrow_id = transaction_escrow_id;
    if not found then raise exception 'Milestone does not belong to this escrow'; end if;
    if transaction_type_value = 'release' and milestone_index_value <> transaction_milestone_index then
      raise exception 'Release allocation does not match its milestone index';
    end if;

    if transaction_type_value = 'deposit' then
      select coalesce(sum(a.amount_lamports), 0)
        into reserved_deposits
        from public.project_escrow_transaction_allocations a
        join public.project_escrow_transactions t on t.id = a.transaction_id
       where a.escrow_milestone_id = new.escrow_milestone_id
         and t.transaction_type = 'deposit'
         and t.confirmation_status in ('submitted', 'confirmed', 'finalized')
         and (excluded_milestone_id is null or a.escrow_milestone_id <> excluded_milestone_id
              or a.transaction_id <> transaction_id_value);
      if reserved_deposits + new.amount_lamports > milestone_allocation then
        raise exception 'Deposit allocations exceed the milestone allocation';
      end if;
    elsif transaction_type_value in ('release', 'refund') then
      select coalesce(sum(a.amount_lamports), 0)
        into finalized_deposits
        from public.project_escrow_transaction_allocations a
        join public.project_escrow_transactions t on t.id = a.transaction_id
       where a.escrow_milestone_id = new.escrow_milestone_id
         and t.transaction_type = 'deposit'
         and t.confirmation_status = 'finalized';
      select coalesce(sum(a.amount_lamports), 0)
        into reserved_settlements
        from public.project_escrow_transaction_allocations a
        join public.project_escrow_transactions t on t.id = a.transaction_id
       where a.escrow_milestone_id = new.escrow_milestone_id
         and t.transaction_type in ('release', 'refund')
         and t.confirmation_status in ('submitted', 'confirmed', 'finalized')
         and (excluded_milestone_id is null or a.escrow_milestone_id <> excluded_milestone_id
              or a.transaction_id <> transaction_id_value);
      if reserved_settlements + new.amount_lamports > finalized_deposits then
        raise exception 'Release or refund allocations exceed finalized deposits for this milestone';
      end if;
      if transaction_type_value = 'release' and new.amount_lamports <> milestone_allocation then
        raise exception 'A release must equal the full milestone allocation';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.guard_project_escrow_transaction_allocation() from public, anon, authenticated, service_role;
create trigger project_escrow_transaction_allocations_guard
  before insert or update or delete on public.project_escrow_transaction_allocations
  for each row execute function public.guard_project_escrow_transaction_allocation();

-- Apply finalized accounting and derive the lifecycle status in the same
-- transaction. Status meanings use only values already present in the table
-- check constraint:
--   pending_initialization: no finalized initialization, with no attempt yet
--     or a submitted/confirmed retry after a failed attempt.
--   initialized: initialization finalized, with no finalized deposits.
--   partially_funded: gross finalized deposits are positive but below the
--     allocation, no release has occurred, and deposits are not all refunded.
--   funded: gross finalized deposits reached the allocation, no release has
--     occurred, and deposits are not all refunded. Refund totals remain separate.
--   refund_pending: at least one submitted/confirmed refund is awaiting outcome.
--   refunded: all finalized deposits were refunded and none were released.
--   partially_released: some amount was released, but allocated funds are not
--     fully settled as released/refunded.
--   completed: the full escrow allocation is settled and at least some was
--     released (the all-refund case is `refunded`).
--   failed: an initialization attempt failed and no retry is currently pending.
-- A failed initialization can be retried with a new signature; the partial
-- unique index allows one nonfailed initialization attempt per escrow.
-- cancellation_pending is reserved: neither this database model nor the
-- current Anchor program has a cancellation transaction/instruction. This
-- trigger does not assign it.
--
-- Failed deposit/release/refund transactions do not change finalized counters.
-- Re-deriving status after INSERT and every status transition clears pending
-- refund state on failure and keeps counters/status atomic with the transaction.
create function public.apply_finalized_project_escrow_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allocation_line record;
  apply_finalized_accounting boolean := false;
  initialization_finalized boolean;
  initialization_failed boolean;
  initialization_pending boolean;
  refund_is_pending boolean;
  allocation_total numeric;
  deposited_total numeric;
  released_total numeric;
  refunded_total numeric;
  derived_lifecycle_status text;
begin
  if tg_op = 'UPDATE' then
    apply_finalized_accounting := old.confirmation_status <> 'finalized'
      and new.confirmation_status = 'finalized';
  end if;
  if apply_finalized_accounting then
    if new.transaction_type = 'initialization' then
      null;
    elsif new.transaction_type = 'deposit' then
      for allocation_line in
        select a.escrow_milestone_id, a.amount_lamports
          from public.project_escrow_transaction_allocations a
         where a.transaction_id = new.id order by a.escrow_milestone_id
      loop
        update public.project_escrow_milestones
           set funded_lamports = funded_lamports + allocation_line.amount_lamports,
               payment_status = case
                 when funded_lamports + allocation_line.amount_lamports = allocated_lamports then 'funded'
                 else 'partially_funded' end
         where id = allocation_line.escrow_milestone_id;
      end loop;
      update public.project_escrows
         set total_deposited_lamports = total_deposited_lamports + new.amount_lamports
       where id = new.escrow_id;
    elsif new.transaction_type = 'release' then
      update public.project_escrow_milestones
         set released_lamports = released_lamports + new.amount_lamports,
             payment_status = 'released'
       where escrow_id = new.escrow_id and onchain_index = new.milestone_index;
      update public.project_escrows
         set total_released_lamports = total_released_lamports + new.amount_lamports
       where id = new.escrow_id;
    elsif new.transaction_type = 'refund' then
      for allocation_line in
        select a.escrow_milestone_id, a.amount_lamports
          from public.project_escrow_transaction_allocations a
         where a.transaction_id = new.id order by a.escrow_milestone_id
      loop
        update public.project_escrow_milestones
           set refunded_lamports = refunded_lamports + allocation_line.amount_lamports,
               payment_status = case
                 when released_lamports + refunded_lamports + allocation_line.amount_lamports = funded_lamports then 'refunded'
                 else 'partially_refunded' end
         where id = allocation_line.escrow_milestone_id;
      end loop;
      update public.project_escrows
         set total_refunded_lamports = total_refunded_lamports + new.amount_lamports
       where id = new.escrow_id;
    end if;
  end if;

  select e.total_allocated_lamports,
         e.total_deposited_lamports,
         e.total_released_lamports,
         e.total_refunded_lamports
    into allocation_total, deposited_total, released_total, refunded_total
    from public.project_escrows e
   where e.id = new.escrow_id;
  if not found then raise exception 'Escrow was not found while deriving lifecycle status'; end if;

  select exists (
           select 1 from public.project_escrow_transactions t
            where t.escrow_id = new.escrow_id
              and t.transaction_type = 'initialization'
              and t.confirmation_status = 'finalized'
         ),
         exists (
           select 1 from public.project_escrow_transactions t
            where t.escrow_id = new.escrow_id
              and t.transaction_type = 'initialization'
              and t.confirmation_status = 'failed'
         ),
         exists (
           select 1 from public.project_escrow_transactions t
            where t.escrow_id = new.escrow_id
              and t.transaction_type = 'initialization'
              and t.confirmation_status in ('submitted', 'confirmed')
         ),
         exists (
           select 1 from public.project_escrow_transactions t
            where t.escrow_id = new.escrow_id
              and t.transaction_type = 'refund'
              and t.confirmation_status in ('submitted', 'confirmed')
         )
    into initialization_finalized, initialization_failed, initialization_pending, refund_is_pending;

  derived_lifecycle_status := case
    when not initialization_finalized and initialization_failed and not initialization_pending then 'failed'
    when not initialization_finalized then 'pending_initialization'
    when refund_is_pending then 'refund_pending'
    when deposited_total = 0 then 'initialized'
    when released_total + refunded_total = allocation_total and released_total > 0 then 'completed'
    when released_total = 0 and refunded_total = deposited_total and deposited_total > 0 then 'refunded'
    when released_total > 0 then 'partially_released'
    when deposited_total = allocation_total then 'funded'
    else 'partially_funded'
  end;

  update public.project_escrows
     set lifecycle_status = derived_lifecycle_status
   where id = new.escrow_id;
  return new;
end;
$$;

revoke all on function public.apply_finalized_project_escrow_transaction() from public, anon, authenticated, service_role;
create trigger project_escrow_transactions_apply_finalized
  after insert or update of confirmation_status on public.project_escrow_transactions
  for each row execute function public.apply_finalized_project_escrow_transaction();

create index project_escrows_client_idx on public.project_escrows(client_id);
create index project_escrows_freelancer_idx on public.project_escrows(freelancer_id);
create index project_escrow_milestones_escrow_idx on public.project_escrow_milestones(escrow_id, onchain_index);
create index project_escrow_transactions_project_recent_idx on public.project_escrow_transactions(project_id, created_at desc);
create index project_escrow_transactions_escrow_status_idx on public.project_escrow_transactions(escrow_id, confirmation_status);

create trigger project_escrows_set_updated_at before update on public.project_escrows
  for each row execute function public.set_project_updated_at();
create trigger project_escrow_milestones_set_updated_at before update on public.project_escrow_milestones
  for each row execute function public.set_project_updated_at();
create trigger project_escrow_transactions_set_updated_at before update on public.project_escrow_transactions
  for each row execute function public.set_project_updated_at();

alter table public.project_escrows enable row level security;
alter table public.project_escrow_milestones enable row level security;
alter table public.project_escrow_transactions enable row level security;
alter table public.project_escrow_transaction_allocations enable row level security;

revoke all on table public.project_escrows, public.project_escrow_milestones,
  public.project_escrow_transactions, public.project_escrow_transaction_allocations
  from public, anon, authenticated, service_role;
grant select on table public.project_escrows, public.project_escrow_milestones,
  public.project_escrow_transactions, public.project_escrow_transaction_allocations to authenticated;
grant select on table public.project_escrows, public.project_escrow_milestones,
  public.project_escrow_transactions, public.project_escrow_transaction_allocations to service_role;
grant insert (project_id, client_id, freelancer_id, client_wallet_address,
  freelancer_wallet_address, escrow_address, total_allocated_lamports)
  on table public.project_escrows to service_role;
-- Lifecycle status is derived by the SECURITY DEFINER finalization trigger;
-- service_role cannot write an arbitrary status that disagrees with accounting.
grant insert (escrow_id, project_id, milestone_id, onchain_index, allocated_lamports)
  on table public.project_escrow_milestones to service_role;
grant insert (escrow_id, project_id, transaction_signature, transaction_type,
  amount_lamports, milestone_index, idempotency_key)
  on table public.project_escrow_transactions to service_role;
grant update (confirmation_status) on table public.project_escrow_transactions to service_role;
grant insert (transaction_id, escrow_id, escrow_milestone_id, amount_lamports)
  on table public.project_escrow_transaction_allocations to service_role;
grant update (amount_lamports) on table public.project_escrow_transaction_allocations to service_role;
grant delete on table public.project_escrow_transaction_allocations to service_role;

create policy "Escrow participants read their escrow"
  on public.project_escrows for select to authenticated
  using (
    (client_id = (select auth.uid()) and exists (
      select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'client' and p.role_confirmed
    ))
    or (freelancer_id = (select auth.uid()) and exists (
      select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'freelancer' and p.role_confirmed
    ) and exists (
      select 1 from public.project_memberships m
       where m.project_id = project_escrows.project_id
         and m.client_id = project_escrows.client_id
         and m.freelancer_id = (select auth.uid())
    ))
  );

create policy "Escrow participants read escrow milestones"
  on public.project_escrow_milestones for select to authenticated
  using (exists (select 1 from public.project_escrows e where e.id = escrow_id));

create policy "Escrow participants read escrow transactions"
  on public.project_escrow_transactions for select to authenticated
  using (exists (select 1 from public.project_escrows e where e.id = escrow_id));

create policy "Escrow participants read transaction allocations"
  on public.project_escrow_transaction_allocations for select to authenticated
  using (exists (select 1 from public.project_escrows e where e.id = escrow_id));

-- Enforce the same milestone ceiling for browser inserts and server RPC inserts.
-- Existing projects and milestones are not deleted or rewritten by this trigger.
create function public.enforce_new_project_milestone_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_count integer;
  source_project_id uuid;
  target_project_id uuid;
  project_to_lock uuid;
begin
  -- A no-op project_id assignment on a legacy over-limit row is harmless.
  if tg_op = 'UPDATE' and new.project_id is not distinct from old.project_id then
    return new;
  end if;
  if tg_op = 'UPDATE' then source_project_id := old.project_id; end if;
  target_project_id := new.project_id;

  -- Lock source and target rows one at a time in UUID order. This trigger runs
  -- before the escrow guard; acquiring both here prevents opposite-direction
  -- reparenting from holding each destination and then deadlocking in the guard.
  for project_to_lock in
    select distinct requested.project_id
      from unnest(array[source_project_id, target_project_id]) as requested(project_id)
     where requested.project_id is not null
     order by requested.project_id
  loop
    perform 1 from public.projects p where p.id = project_to_lock for update;
    if not found then raise exception 'Project not found'; end if;
  end loop;

  select count(*) into existing_count from public.project_milestones m
   where m.project_id = new.project_id and m.id <> new.id;
  if existing_count >= 32 then raise exception 'Projects may have at most 32 milestones'; end if;
  return new;
end;
$$;

revoke all on function public.enforce_new_project_milestone_limit() from public, anon, authenticated, service_role;
create trigger project_milestones_enforce_32
  before insert or update of project_id on public.project_milestones
  for each row execute function public.enforce_new_project_milestone_limit();

-- Once an escrow snapshots a project's allocation, prevent edits to the fields
-- that determine its on-chain order/value. Status and descriptive edits remain
-- available. Project row locks serialize this guard with escrow creation.
create function public.guard_escrowed_project_milestone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_project_id uuid;
  target_project_id uuid;
  project_to_lock uuid;
begin
  if tg_op = 'INSERT' then
    target_project_id := new.project_id;
  else
    source_project_id := old.project_id;
    if tg_op = 'UPDATE' then target_project_id := new.project_id; end if;
  end if;
  -- Use the same deterministic row-by-row UUID order as the milestone limit
  -- and budget validator triggers, including for source/target reparenting.
  for project_to_lock in
    select distinct requested.project_id
      from unnest(array[source_project_id, target_project_id]) as requested(project_id)
     where requested.project_id is not null
     order by requested.project_id
  loop
    perform 1 from public.projects p where p.id = project_to_lock for update;
    if not found then raise exception 'Project not found'; end if;
  end loop;

  if tg_op = 'INSERT' then
    if exists (select 1 from public.project_escrows e where e.project_id = new.project_id) then
      raise exception 'Milestones cannot be added after escrow allocation is initialized';
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if exists (select 1 from public.project_escrows e where e.project_id = old.project_id) then
      raise exception 'Milestones cannot be deleted after escrow allocation is initialized';
    end if;
    return old;
  end if;

  if new.project_id is distinct from old.project_id
     or new.amount is distinct from old.amount
     or new.currency is distinct from old.currency
     or new.sequence_number is distinct from old.sequence_number then
    if exists (select 1 from public.project_escrows e where e.project_id in (old.project_id, new.project_id)) then
      raise exception 'Escrowed milestone allocation fields are immutable';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_escrowed_project_milestone() from public, anon, authenticated, service_role;
create trigger project_milestones_guard_escrow
  before insert or update of project_id, amount, currency, sequence_number or delete
  on public.project_milestones
  for each row execute function public.guard_escrowed_project_milestone();

-- Replace the current RPC in a new migration so future project creation accepts
-- at most 32 milestones. Existing rows remain untouched. Function signature,
-- role checks, transaction behavior, and grants are preserved from the deployed
-- implementation; only the maximum count and its message are changed.
create or replace function public.create_project_with_milestones(
  p_title text,
  p_description text,
  p_budget_amount numeric,
  p_deadline date,
  p_required_skills text[],
  p_status text,
  p_milestones jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  new_project_id uuid;
  milestone jsonb;
  milestone_amount numeric;
  milestone_due_date date;
  total_allocation numeric(20, 9) := 0;
  clean_skills text[];
  milestone_count integer;
  sequence integer := 0;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.profiles profile where profile.id = current_user_id and profile.role = 'client' and profile.role_confirmed) then
    raise exception 'A confirmed Client profile is required to create a project';
  end if;
  if p_title is null or char_length(trim(p_title)) not between 1 and 120 then raise exception 'Project title is required and must be 120 characters or fewer'; end if;
  if p_description is null or char_length(trim(p_description)) not between 1 and 5000 then raise exception 'Project description is required and must be 5000 characters or fewer'; end if;
  if p_budget_amount is null or p_budget_amount <= 0 or p_budget_amount <> round(p_budget_amount, 9) then raise exception 'Budget must be positive and use at most 9 decimal places'; end if;
  if p_deadline is null or p_deadline < current_date then raise exception 'Project deadline must be today or later'; end if;
  if p_status is null or p_status not in ('draft', 'open') then raise exception 'New projects can only be saved as Draft or published as Open'; end if;
  clean_skills := coalesce(
    (select array_agg(skill order by skill) from (
      select distinct lower(trim(raw_skill)) as skill
      from unnest(coalesce(p_required_skills, array[]::text[])) as skills(raw_skill)
      where trim(raw_skill) <> ''
    ) normalized), array[]::text[]
  );
  if cardinality(clean_skills) > 20 or exists (select 1 from unnest(clean_skills) as skills(skill) where char_length(skill) > 40) then
    raise exception 'Use at most 20 skills, each 40 characters or fewer';
  end if;
  if p_milestones is null or jsonb_typeof(p_milestones) <> 'array' then raise exception 'Milestones must be supplied as a list'; end if;
  milestone_count := jsonb_array_length(p_milestones);
  if milestone_count < 1 or milestone_count > 32 then raise exception 'A project needs between 1 and 32 milestones'; end if;
  for milestone in select value from jsonb_array_elements(p_milestones) as items(value) loop
    if jsonb_typeof(milestone) <> 'object' or nullif(trim(milestone ->> 'title'), '') is null
      or char_length(trim(milestone ->> 'title')) > 120 or char_length(coalesce(milestone ->> 'description', '')) > 2000
      or jsonb_typeof(milestone -> 'amount') is distinct from 'number' or nullif(milestone ->> 'due_date', '') is null then
      raise exception 'Each milestone needs a title, positive amount, valid due date, and description under 2000 characters';
    end if;
    milestone_amount := (milestone ->> 'amount')::numeric;
    milestone_due_date := (milestone ->> 'due_date')::date;
    if milestone_amount <= 0 or milestone_amount <> round(milestone_amount, 9) then raise exception 'Milestone amounts must be positive and use at most 9 decimal places'; end if;
    if milestone_due_date < current_date or milestone_due_date > p_deadline then raise exception 'Milestone due dates must be today or later and on or before the project deadline'; end if;
    total_allocation := total_allocation + milestone_amount;
  end loop;
  if total_allocation > p_budget_amount then raise exception 'Milestone allocations cannot exceed the project budget'; end if;
  insert into public.projects (client_id, title, description, budget_amount, budget_currency, deadline, required_skills, status)
    values (current_user_id, trim(p_title), trim(p_description), p_budget_amount, 'SOL', p_deadline, clean_skills, p_status)
    returning id into new_project_id;
  for milestone in select value from jsonb_array_elements(p_milestones) with ordinality as items(value, ordinal) order by ordinal loop
    sequence := sequence + 1;
    insert into public.project_milestones (project_id, title, description, amount, currency, due_date, sequence_number)
    values (new_project_id, trim(milestone ->> 'title'), coalesce(trim(milestone ->> 'description'), ''),
      (milestone ->> 'amount')::numeric, 'SOL', (milestone ->> 'due_date')::date, sequence);
  end loop;
  return new_project_id;
end;
$$;

revoke all on function public.create_project_with_milestones(text, text, numeric, date, text[], text, jsonb) from public, anon;
grant execute on function public.create_project_with_milestones(text, text, numeric, date, text[], text, jsonb) to authenticated;

-- Report-only discovery for legacy projects above the Anchor limit:
-- select p.id, count(m.id) as milestone_count
-- from public.projects p left join public.project_milestones m on m.project_id = p.id
-- group by p.id having count(m.id) > 32 order by milestone_count desc;
-- Keep such projects intact and ineligible for escrow until their owners
-- explicitly restructure them; do not silently truncate milestone records.

notify pgrst, 'reload schema';
