-- Verified Solana wallet registrations for ProofFlow.

create table if not exists public.user_wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  wallet_address text not null
    check (char_length(wallet_address) between 32 and 44),
  network text not null default 'devnet'
    check (network in ('devnet')),
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint user_wallets_user_id_unique unique (user_id),
  constraint user_wallets_wallet_address_unique unique (wallet_address)
);

create index if not exists user_wallets_user_id_idx
  on public.user_wallets(user_id);

alter table public.user_wallets enable row level security;

-- Users can view their own verified wallets.
revoke all on table public.user_wallets from anon, authenticated;
grant select on table public.user_wallets to authenticated;
grant all on table public.user_wallets to service_role;

drop policy if exists "Users can read their own wallets"
  on public.user_wallets;

create policy "Users can read their own wallets"
  on public.user_wallets
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Verification challenges are server-managed only.
create table if not exists public.wallet_verification_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  wallet_address text not null,
  message text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists wallet_challenges_user_id_idx
  on public.wallet_verification_challenges(user_id);

create index if not exists wallet_challenges_expiry_idx
  on public.wallet_verification_challenges(expires_at);

alter table public.wallet_verification_challenges enable row level security;

revoke all on table public.wallet_verification_challenges
  from anon, authenticated;

grant all on table public.wallet_verification_challenges
  to service_role;
