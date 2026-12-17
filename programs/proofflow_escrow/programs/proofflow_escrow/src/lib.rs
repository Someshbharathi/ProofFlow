use anchor_lang::prelude::*;
pub mod lifecycle;
use anchor_lang::solana_program::{
    ed25519_program,
    sysvar::instructions::{load_current_index_checked, load_instruction_at_checked},
};
use anchor_lang::system_program::{transfer, Transfer};
pub use lifecycle::*;

declare_id!("9g9oKTmG9QdeEPgmHGKkjm6RW1vt5Bc1uvAzqDH79suE");

pub const ESCROW_SEED: &[u8] = b"escrow";
pub const CONFIG_SEED: &[u8] = b"config";
pub const MAX_MILESTONES: usize = 32;
pub const MAX_AUTH_VALIDITY_SLOTS: u64 = 150;
pub const RELEASE_AUTHORITY_ROTATION_DELAY_SLOTS: u64 = 150;
pub const RELEASE_AUTH_DOMAIN: &[u8] = b"PROOFFLOW::ESCROW::RELEASE_MILESTONE::V1\0";
pub const INITIALIZE_AUTH_DOMAIN: &[u8] = b"PROOFFLOW::ESCROW::INITIALIZE_V1\0";

#[program]
pub mod proofflow_escrow {
    use super::*;

    pub fn setup_council(
        ctx: Context<SetupCouncil>,
        governors: [Pubkey; 3],
        arbiters: [Pubkey; 3],
        signer: Pubkey,
    ) -> Result<()> {
        lifecycle::setup(ctx, governors, arbiters, signer)
    }
    pub fn govern(ctx: Context<Govern>, epoch: u64, op: u8, next: Pubkey) -> Result<()> {
        lifecycle::direct()?;
        let clock = Clock::get()?;
        ctx.accounts.council.govern(
            ctx.accounts.first.key(),
            ctx.accounts.second.key(),
            epoch,
            op,
            next,
            clock.unix_timestamp,
            clock.slot,
        )
    }
    pub fn open_agreement(ctx: Context<OpenAgreement>, terms: Terms) -> Result<()> {
        lifecycle::open(ctx, terms)
    }
    pub fn lifecycle_action(ctx: Context<Act>, command: Command) -> Result<()> {
        lifecycle::act(ctx, command)
    }

    /// One-time configuration. Only the current upgrade authority can install the backend attestor.
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        trusted_release_authority: Pubkey,
    ) -> Result<()> {
        require!(
            trusted_release_authority != Pubkey::default(),
            EscrowError::InvalidReleaseAuthority
        );
        require_keys_neq!(
            trusted_release_authority,
            ctx.accounts.upgrade_authority.key(),
            EscrowError::InvalidReleaseAuthority
        );
        verify_program_upgrade_authority(
            &ctx.accounts.program.to_account_info(),
            &ctx.accounts.program_data.to_account_info(),
            &ctx.accounts.upgrade_authority.key(),
        )?;
        let config = &mut ctx.accounts.config;
        config.trusted_release_authority = trusted_release_authority;
        config.pending_release_authority = Pubkey::default();
        config.rotation_not_before_slot = 0;
        config.initialized_by = ctx.accounts.upgrade_authority.key();
        config.created_at = Clock::get()?.unix_timestamp;
        config.bump = ctx.bumps.config;
        Ok(())
    }

    /// Proposes a release-signer change. Only the current program upgrade authority can propose.
    /// The proposal takes effect after a delay, and never grants payment authority to the signer.
    pub fn propose_release_authority_rotation(
        ctx: Context<GovernReleaseAuthority>,
        new_release_authority: Pubkey,
    ) -> Result<()> {
        let config = &mut ctx.accounts.config;
        require!(
            new_release_authority != Pubkey::default()
                && new_release_authority != config.trusted_release_authority
                && new_release_authority != ctx.accounts.upgrade_authority.key(),
            EscrowError::InvalidReleaseAuthority
        );
        require_keys_neq!(
            config.trusted_release_authority,
            ctx.accounts.upgrade_authority.key(),
            EscrowError::InvalidReleaseAuthority
        );
        verify_program_upgrade_authority(
            &ctx.accounts.program.to_account_info(),
            &ctx.accounts.program_data.to_account_info(),
            &ctx.accounts.upgrade_authority.key(),
        )?;
        require!(
            config.pending_release_authority == Pubkey::default(),
            EscrowError::RotationAlreadyPending
        );
        let current_slot = Clock::get()?.slot;
        let activation_slot = current_slot
            .checked_add(RELEASE_AUTHORITY_ROTATION_DELAY_SLOTS)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        config.pending_release_authority = new_release_authority;
        config.rotation_not_before_slot = activation_slot;
        emit!(ReleaseAuthorityRotationProposed {
            old_authority: config.trusted_release_authority,
            new_authority: new_release_authority,
            proposed_by: ctx.accounts.upgrade_authority.key(),
            activation_slot,
        });
        Ok(())
    }

    /// Cancels a pending rotation. The current program upgrade authority must sign.
    pub fn cancel_release_authority_rotation(ctx: Context<GovernReleaseAuthority>) -> Result<()> {
        verify_program_upgrade_authority(
            &ctx.accounts.program.to_account_info(),
            &ctx.accounts.program_data.to_account_info(),
            &ctx.accounts.upgrade_authority.key(),
        )?;
        let config = &mut ctx.accounts.config;
        require!(
            config.pending_release_authority != Pubkey::default(),
            EscrowError::NoRotationPending
        );
        let cancelled_authority = config.pending_release_authority;
        config.pending_release_authority = Pubkey::default();
        config.rotation_not_before_slot = 0;
        emit!(ReleaseAuthorityRotationCancelled {
            current_authority: config.trusted_release_authority,
            cancelled_authority,
            cancelled_by: ctx.accounts.upgrade_authority.key(),
        });
        Ok(())
    }

    /// Activates a pending signer after the governance delay. Only the current upgrade authority
    /// can execute; the new signer remains an attestor and cannot transfer funds independently.
    pub fn execute_release_authority_rotation(ctx: Context<GovernReleaseAuthority>) -> Result<()> {
        verify_program_upgrade_authority(
            &ctx.accounts.program.to_account_info(),
            &ctx.accounts.program_data.to_account_info(),
            &ctx.accounts.upgrade_authority.key(),
        )?;
        let current_slot = Clock::get()?.slot;
        let config = &mut ctx.accounts.config;
        require!(
            config.pending_release_authority != Pubkey::default(),
            EscrowError::NoRotationPending
        );
        require!(
            current_slot >= config.rotation_not_before_slot,
            EscrowError::RotationDelayNotElapsed
        );
        let old_authority = config.trusted_release_authority;
        let new_authority = config.pending_release_authority;
        config.trusted_release_authority = new_authority;
        config.pending_release_authority = Pubkey::default();
        config.rotation_not_before_slot = 0;
        emit!(ReleaseAuthorityRotated {
            old_authority,
            new_authority,
            executed_by: ctx.accounts.upgrade_authority.key(),
            executed_at_slot: current_slot,
        });
        Ok(())
    }

    /// Creates a project escrow. The signer becomes the on-chain client authority.
    /// `project_id` must be a stable, application-generated 32-byte identifier hash.
    pub fn initialize_escrow(
        ctx: Context<InitializeEscrow>,
        project_id: [u8; 32],
        freelancer: Pubkey,
        total_amount: u64,
        milestone_amounts: Vec<u64>,
        nonce: [u8; 32],
        expires_at_slot: u64,
    ) -> Result<()> {
        require!(project_id != [0; 32], EscrowError::InvalidProjectId);
        require_keys_neq!(
            ctx.accounts.client.key(),
            freelancer,
            EscrowError::InvalidFreelancer
        );
        require_keys_neq!(
            ctx.accounts.escrow.key(),
            freelancer,
            EscrowError::InvalidFreelancer
        );
        require_keys_neq!(
            ctx.accounts.config.key(),
            freelancer,
            EscrowError::InvalidFreelancer
        );
        require_keys_neq!(
            ctx.accounts.client.key(),
            ctx.accounts.config.trusted_release_authority,
            EscrowError::InvalidReleaseAuthority
        );
        require!(total_amount > 0, EscrowError::InvalidTotalAmount);
        require!(
            !milestone_amounts.is_empty() && milestone_amounts.len() <= MAX_MILESTONES,
            EscrowError::InvalidMilestoneCount
        );

        let mut allocation = 0_u64;
        let mut milestones = Vec::with_capacity(milestone_amounts.len());
        for amount in milestone_amounts {
            require!(amount > 0, EscrowError::InvalidMilestoneAmount);
            allocation = allocation
                .checked_add(amount)
                .ok_or(EscrowError::ArithmeticOverflow)?;
            milestones.push(Milestone {
                amount,
                status: MilestonePaymentStatus::Pending,
            });
        }
        require!(allocation == total_amount, EscrowError::AllocationMismatch);

        require!(nonce != [0; 32], EscrowError::InvalidNonce);
        let clock = Clock::get()?;
        require!(
            expires_at_slot > clock.slot,
            EscrowError::AuthorizationExpired
        );
        let latest_expiry = clock
            .slot
            .checked_add(MAX_AUTH_VALIDITY_SLOTS)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        require!(
            expires_at_slot <= latest_expiry,
            EscrowError::AuthorizationExpiryTooFar
        );
        let escrow_key = ctx.accounts.escrow.key();
        let message = initialize_authorization_message(
            &crate::ID,
            &escrow_key,
            &project_id,
            &ctx.accounts.client.key(),
            &freelancer,
            total_amount,
            &milestones,
            &ctx.accounts.config.trusted_release_authority,
            &nonce,
            expires_at_slot,
        );
        verify_prior_ed25519_attestation(
            &ctx.accounts.instructions.to_account_info(),
            &ctx.accounts.config.trusted_release_authority,
            &message,
        )?;

        let escrow = &mut ctx.accounts.escrow;
        escrow.project_id = project_id;
        escrow.client = ctx.accounts.client.key();
        escrow.freelancer = freelancer;
        escrow.total_amount = total_amount;
        escrow.deposited_amount = 0;
        escrow.released_amount = 0;
        escrow.milestone_count = milestones.len() as u8;
        escrow.milestones = milestones;
        escrow.used_nonces = Vec::new();
        escrow.status = EscrowStatus::Initialized;
        escrow.created_at = Clock::get()?.unix_timestamp;
        escrow.rent_reserve = Rent::get()?.minimum_balance(Escrow::SPACE);
        escrow.bump = ctx.bumps.escrow;

        Ok(())
    }

    /// Allows only the recorded client to deposit SOL into the program-owned escrow PDA.
    /// Deposits may be made in multiple positive installments, up to the exact total.
    pub fn deposit_escrow(ctx: Context<DepositEscrow>, amount: u64) -> Result<()> {
        require!(amount > 0, EscrowError::ZeroDeposit);

        let escrow = &ctx.accounts.escrow;
        require!(
            escrow.status != EscrowStatus::Funded,
            EscrowError::EscrowAlreadyFunded
        );
        let next_deposit = escrow
            .deposited_amount
            .checked_add(amount)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        require!(
            next_deposit <= escrow.total_amount,
            EscrowError::DepositExceedsTotal
        );

        let cpi_accounts = Transfer {
            from: ctx.accounts.client.to_account_info(),
            to: ctx.accounts.escrow.to_account_info(),
        };
        transfer(
            CpiContext::new(ctx.accounts.system_program.to_account_info(), cpi_accounts),
            amount,
        )?;

        let escrow = &mut ctx.accounts.escrow;
        escrow.deposited_amount = next_deposit;
        escrow.status = if next_deposit == escrow.total_amount {
            EscrowStatus::Funded
        } else {
            EscrowStatus::PartiallyFunded
        };
        Ok(())
    }

    /// Pays exactly one recorded milestone to the recorded Freelancer.
    /// The Client transaction signature and a prior Ed25519 backend attestation are both required.
    pub fn release_milestone(
        ctx: Context<ReleaseMilestone>,
        milestone_index: u8,
        amount: u64,
        nonce: [u8; 32],
        expires_at_slot: u64,
    ) -> Result<()> {
        let escrow = &ctx.accounts.escrow;
        require_keys_neq!(
            escrow.client,
            ctx.accounts.config.trusted_release_authority,
            EscrowError::InvalidReleaseAuthority
        );
        require!(
            escrow.status == EscrowStatus::Funded
                || escrow.status == EscrowStatus::PartiallyReleased,
            EscrowError::EscrowNotFunded
        );
        let index = milestone_index as usize;
        require!(
            index < escrow.milestone_count as usize,
            EscrowError::InvalidMilestoneIndex
        );
        let milestone = escrow
            .milestones
            .get(index)
            .ok_or(EscrowError::InvalidMilestoneIndex)?;
        require!(
            milestone.status == MilestonePaymentStatus::Pending,
            EscrowError::MilestoneAlreadyReleased
        );
        require!(
            amount == milestone.amount,
            EscrowError::InvalidReleaseAmount
        );
        require!(nonce != [0; 32], EscrowError::InvalidNonce);
        require!(
            !escrow.used_nonces.iter().any(|used| used == &nonce),
            EscrowError::NonceAlreadyUsed
        );
        require!(
            escrow.used_nonces.len() < escrow.milestone_count as usize,
            EscrowError::NonceCapacityExceeded
        );

        let clock = Clock::get()?;
        require!(
            expires_at_slot > clock.slot,
            EscrowError::AuthorizationExpired
        );
        let latest_expiry = clock
            .slot
            .checked_add(MAX_AUTH_VALIDITY_SLOTS)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        require!(
            expires_at_slot <= latest_expiry,
            EscrowError::AuthorizationExpiryTooFar
        );

        let escrow_key = ctx.accounts.escrow.key();
        let message = release_authorization_message(
            &crate::ID,
            &escrow_key,
            &escrow.project_id,
            milestone_index,
            amount,
            &escrow.client,
            &escrow.freelancer,
            &ctx.accounts.config.trusted_release_authority,
            &nonce,
            expires_at_slot,
        );
        verify_prior_ed25519_attestation(
            &ctx.accounts.instructions.to_account_info(),
            &ctx.accounts.config.trusted_release_authority,
            &message,
        )?;

        let escrow_info = ctx.accounts.escrow.to_account_info();
        let freelancer_info = ctx.accounts.freelancer.to_account_info();
        let current_escrow_lamports = escrow_info.lamports();
        let current_rent_minimum = Rent::get()?.minimum_balance(Escrow::SPACE);
        let required_rent_reserve =
            effective_rent_reserve(escrow.rent_reserve, current_rent_minimum);
        let chain_spendable = current_escrow_lamports
            .checked_sub(required_rent_reserve)
            .ok_or(EscrowError::InsufficientEscrowBalance)?;
        let recorded_unreleased = escrow
            .deposited_amount
            .checked_sub(escrow.released_amount)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        require!(
            chain_spendable >= amount && recorded_unreleased >= amount,
            EscrowError::InsufficientEscrowBalance
        );
        let next_released = escrow
            .released_amount
            .checked_add(amount)
            .ok_or(EscrowError::ArithmeticOverflow)?;
        require!(
            next_released <= escrow.deposited_amount && next_released <= escrow.total_amount,
            EscrowError::InsufficientEscrowBalance
        );
        let next_escrow_lamports = current_escrow_lamports
            .checked_sub(amount)
            .ok_or(EscrowError::InsufficientEscrowBalance)?;
        require!(
            next_escrow_lamports >= required_rent_reserve,
            EscrowError::RentReserveViolation
        );
        let next_freelancer_lamports = freelancer_info
            .lamports()
            .checked_add(amount)
            .ok_or(EscrowError::ArithmeticOverflow)?;

        **escrow_info.try_borrow_mut_lamports()? = next_escrow_lamports;
        **freelancer_info.try_borrow_mut_lamports()? = next_freelancer_lamports;

        let escrow = &mut ctx.accounts.escrow;
        escrow.rent_reserve = required_rent_reserve;
        escrow.released_amount = next_released;
        escrow.milestones[index].status = MilestonePaymentStatus::Released;
        escrow.used_nonces.push(nonce);
        escrow.status = if escrow
            .milestones
            .iter()
            .all(|item| item.status == MilestonePaymentStatus::Released)
        {
            EscrowStatus::Complete
        } else {
            EscrowStatus::PartiallyReleased
        };

        emit!(MilestoneReleased {
            escrow: escrow_key,
            project_id: escrow.project_id,
            milestone_index,
            amount,
            client: escrow.client,
            freelancer: escrow.freelancer,
            nonce,
            released_at_slot: clock.slot,
        });
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(project_id: [u8; 32])]
pub struct InitializeEscrow<'info> {
    #[account(mut)]
    pub client: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(
        init,
        payer = client,
        space = Escrow::SPACE,
        seeds = [ESCROW_SEED, project_id.as_ref()],
        bump
    )]
    pub escrow: Account<'info, Escrow>,
    pub system_program: Program<'info, System>,
    /// CHECK: Anchor constrains this to Solana's Instructions sysvar.
    #[account(address = anchor_lang::solana_program::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub upgrade_authority: Signer<'info>,
    #[account(
        init,
        payer = upgrade_authority,
        space = ProtocolConfig::SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, ProtocolConfig>,
    /// CHECK: Verified as this program's executable account in the handler.
    #[account(address = crate::ID)]
    pub program: UncheckedAccount<'info>,
    /// CHECK: Address, owner, and upgrade authority are verified against ProgramData in the handler.
    pub program_data: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct GovernReleaseAuthority<'info> {
    #[account(mut)]
    pub upgrade_authority: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    /// CHECK: Verified against this program's ProgramData account in the handler.
    #[account(address = crate::ID)]
    pub program: UncheckedAccount<'info>,
    /// CHECK: Address, owner, and upgrade authority are verified in the handler.
    pub program_data: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct DepositEscrow<'info> {
    #[account(mut)]
    pub client: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.project_id.as_ref()],
        bump = escrow.bump,
        has_one = client
    )]
    pub escrow: Account<'info, Escrow>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ReleaseMilestone<'info> {
    pub client: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ProtocolConfig>,
    #[account(
        mut,
        seeds = [ESCROW_SEED, escrow.project_id.as_ref()],
        bump = escrow.bump,
        has_one = client
    )]
    pub escrow: Account<'info, Escrow>,
    /// CHECK: Address is constrained to the Freelancer stored in the escrow.
    #[account(mut, address = escrow.freelancer)]
    pub freelancer: UncheckedAccount<'info>,
    /// CHECK: Anchor verifies this is Solana's instructions sysvar; the handler inspects prior Ed25519 verification.
    #[account(address = anchor_lang::solana_program::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,
}

#[account]
pub struct Escrow {
    pub project_id: [u8; 32],
    pub client: Pubkey,
    pub freelancer: Pubkey,
    pub total_amount: u64,
    pub deposited_amount: u64,
    pub released_amount: u64,
    pub milestone_count: u8,
    pub milestones: Vec<Milestone>,
    pub used_nonces: Vec<[u8; 32]>,
    pub status: EscrowStatus,
    pub created_at: i64,
    pub rent_reserve: u64,
    pub bump: u8,
}

impl Escrow {
    // discriminator + fixed fields + a Vec length prefix and capacity for 32 milestones.
    pub const SPACE: usize = 8
        + 32
        + 32
        + 32
        + 8
        + 8
        + 8
        + 1
        + 4
        + MAX_MILESTONES * (8 + 1)
        + 4
        + MAX_MILESTONES * 32
        + 1
        + 8
        + 8
        + 1;
}

#[account]
pub struct ProtocolConfig {
    pub trusted_release_authority: Pubkey,
    pub pending_release_authority: Pubkey,
    pub rotation_not_before_slot: u64,
    pub initialized_by: Pubkey,
    pub created_at: i64,
    pub bump: u8,
}

impl ProtocolConfig {
    pub const SPACE: usize = 8 + 32 + 32 + 8 + 32 + 8 + 1;
}

/// Canonical byte encoding signed by the escrow's recorded release authority.
pub fn release_authorization_message(
    program_id: &Pubkey,
    escrow: &Pubkey,
    project_id: &[u8; 32],
    milestone_index: u8,
    amount: u64,
    client: &Pubkey,
    freelancer: &Pubkey,
    release_authority: &Pubkey,
    nonce: &[u8; 32],
    expires_at_slot: u64,
) -> Vec<u8> {
    let mut message = Vec::with_capacity(RELEASE_AUTH_DOMAIN.len() + 32 * 6 + 1 + 8 + 8);
    message.extend_from_slice(RELEASE_AUTH_DOMAIN);
    message.extend_from_slice(program_id.as_ref());
    message.extend_from_slice(escrow.as_ref());
    message.extend_from_slice(project_id);
    message.push(milestone_index);
    message.extend_from_slice(&amount.to_le_bytes());
    message.extend_from_slice(client.as_ref());
    message.extend_from_slice(freelancer.as_ref());
    message.extend_from_slice(release_authority.as_ref());
    message.extend_from_slice(nonce);
    message.extend_from_slice(&expires_at_slot.to_le_bytes());
    message
}

/// Canonical initialization authorization binds project metadata and all allocations.
pub fn initialize_authorization_message(
    program_id: &Pubkey,
    escrow: &Pubkey,
    project_id: &[u8; 32],
    client: &Pubkey,
    freelancer: &Pubkey,
    total_amount: u64,
    milestones: &[Milestone],
    release_authority: &Pubkey,
    nonce: &[u8; 32],
    expires_at_slot: u64,
) -> Vec<u8> {
    let mut message = Vec::with_capacity(
        INITIALIZE_AUTH_DOMAIN.len() + 32 * 6 + 8 + 1 + milestones.len() * 8 + 32 + 8,
    );
    message.extend_from_slice(INITIALIZE_AUTH_DOMAIN);
    message.extend_from_slice(program_id.as_ref());
    message.extend_from_slice(escrow.as_ref());
    message.extend_from_slice(project_id);
    message.extend_from_slice(client.as_ref());
    message.extend_from_slice(freelancer.as_ref());
    message.extend_from_slice(&total_amount.to_le_bytes());
    message.push(milestones.len() as u8);
    for milestone in milestones {
        message.extend_from_slice(&milestone.amount.to_le_bytes());
    }
    message.extend_from_slice(release_authority.as_ref());
    message.extend_from_slice(nonce);
    message.extend_from_slice(&expires_at_slot.to_le_bytes());
    message
}

fn effective_rent_reserve(initial_reserve: u64, current_minimum: u64) -> u64 {
    initial_reserve.max(current_minimum)
}

fn verify_program_upgrade_authority(
    program: &AccountInfo<'_>,
    program_data: &AccountInfo<'_>,
    signer: &Pubkey,
) -> Result<()> {
    let loader_id = anchor_lang::solana_program::bpf_loader_upgradeable::id();
    let expected_program_data =
        anchor_lang::solana_program::bpf_loader_upgradeable::get_program_data_address(&crate::ID);
    require!(program.executable, EscrowError::InvalidProgramData);
    require_keys_eq!(*program.key, crate::ID, EscrowError::InvalidProgramData);
    require_keys_eq!(
        *program_data.key,
        expected_program_data,
        EscrowError::InvalidProgramData
    );
    require_keys_eq!(
        *program_data.owner,
        loader_id,
        EscrowError::InvalidProgramData
    );

    let data = program_data.try_borrow_data()?;
    let metadata_len = anchor_lang::solana_program::bpf_loader_upgradeable::UpgradeableLoaderState::size_of_programdata_metadata();
    require!(data.len() >= metadata_len, EscrowError::InvalidProgramData);
    let state = bincode::deserialize::<
        anchor_lang::solana_program::bpf_loader_upgradeable::UpgradeableLoaderState,
    >(&data[..metadata_len])
    .map_err(|_| error!(EscrowError::InvalidProgramData))?;
    match state {
        anchor_lang::solana_program::bpf_loader_upgradeable::UpgradeableLoaderState::ProgramData {
            upgrade_authority_address: Some(upgrade_authority),
            ..
        } => {
            require_keys_eq!(upgrade_authority, *signer, EscrowError::UnauthorizedConfigInitializer);
            Ok(())
        }
        _ => err!(EscrowError::UnauthorizedConfigInitializer),
    }
}

/// Requires a canonical Ed25519 precompile instruction earlier in this transaction.
/// The runtime verifies its signature; this function binds the verified key and exact message.
fn verify_prior_ed25519_attestation(
    instructions_sysvar: &AccountInfo<'_>,
    authority: &Pubkey,
    message: &[u8],
) -> Result<()> {
    let current_index = load_current_index_checked(instructions_sysvar)
        .map_err(|_| error!(EscrowError::InvalidAuthorization))?;
    require!(current_index > 0, EscrowError::InvalidAuthorization);
    let current_instruction =
        load_instruction_at_checked(current_index as usize, instructions_sysvar)
            .map_err(|_| error!(EscrowError::InvalidAuthorization))?;
    // Reject CPI invocation so the Client's transaction signature cannot be
    // forwarded through an opaque third-party program instruction.
    require_keys_eq!(
        current_instruction.program_id,
        crate::ID,
        EscrowError::InvalidAuthorization
    );
    let message_length =
        u16::try_from(message.len()).map_err(|_| error!(EscrowError::InvalidAuthorization))?;
    let mut canonical_header = vec![1, 0, 48, 0, 255, 255, 16, 0, 255, 255, 112, 0];
    canonical_header.extend_from_slice(&message_length.to_le_bytes());
    canonical_header.extend_from_slice(&[255, 255]);

    let expected_data_length = 112_usize
        .checked_add(message.len())
        .ok_or(EscrowError::ArithmeticOverflow)?;
    let mut verified = false;
    for index in 0..current_index {
        let instruction = load_instruction_at_checked(index as usize, instructions_sysvar)
            .map_err(|_| error!(EscrowError::InvalidAuthorization))?;
        if instruction.program_id != ed25519_program::id()
            || instruction.data.len() != expected_data_length
        {
            continue;
        }
        let data = instruction.data.as_slice();
        if data.get(..16) == Some(canonical_header.as_slice())
            && data.get(16..48) == Some(authority.as_ref())
            && data.get(112..) == Some(message)
        {
            verified = true;
            break;
        }
    }
    require!(verified, EscrowError::InvalidAuthorization);
    Ok(())
}

#[event]
pub struct MilestoneReleased {
    pub escrow: Pubkey,
    pub project_id: [u8; 32],
    pub milestone_index: u8,
    pub amount: u64,
    pub client: Pubkey,
    pub freelancer: Pubkey,
    pub nonce: [u8; 32],
    pub released_at_slot: u64,
}

#[event]
pub struct ReleaseAuthorityRotationProposed {
    pub old_authority: Pubkey,
    pub new_authority: Pubkey,
    pub proposed_by: Pubkey,
    pub activation_slot: u64,
}

#[event]
pub struct ReleaseAuthorityRotationCancelled {
    pub current_authority: Pubkey,
    pub cancelled_authority: Pubkey,
    pub cancelled_by: Pubkey,
}

#[event]
pub struct ReleaseAuthorityRotated {
    pub old_authority: Pubkey,
    pub new_authority: Pubkey,
    pub executed_by: Pubkey,
    pub executed_at_slot: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub struct Milestone {
    pub amount: u64,
    pub status: MilestonePaymentStatus,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum MilestonePaymentStatus {
    Pending,
    Released,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum EscrowStatus {
    Initialized,
    PartiallyFunded,
    Funded,
    PartiallyReleased,
    Complete,
}

#[error_code]
pub enum EscrowError {
    #[msg("Project identifier cannot be all zeroes")]
    InvalidProjectId,
    #[msg("Client and Freelancer must be different wallets")]
    InvalidFreelancer,
    #[msg("Total escrow amount must be greater than zero")]
    InvalidTotalAmount,
    #[msg("Escrow must contain between 1 and 32 milestones")]
    InvalidMilestoneCount,
    #[msg("Every milestone amount must be greater than zero")]
    InvalidMilestoneAmount,
    #[msg("Milestone allocations must equal the escrow total")]
    AllocationMismatch,
    #[msg("Checked arithmetic overflow")]
    ArithmeticOverflow,
    #[msg("A deposit must be greater than zero")]
    ZeroDeposit,
    #[msg("Escrow is already fully funded")]
    EscrowAlreadyFunded,
    #[msg("Deposit would exceed the escrow total")]
    DepositExceedsTotal,
    #[msg("Release authority must be a separate, nonzero trusted signer")]
    InvalidReleaseAuthority,
    #[msg("A release-authority rotation is already pending")]
    RotationAlreadyPending,
    #[msg("No release-authority rotation is pending")]
    NoRotationPending,
    #[msg("Release-authority rotation delay has not elapsed")]
    RotationDelayNotElapsed,
    #[msg("Only the current upgrade authority can initialize protocol release configuration")]
    UnauthorizedConfigInitializer,
    #[msg("ProgramData account is invalid or the program is not upgradeable")]
    InvalidProgramData,
    #[msg("Escrow must be fully funded before milestone release")]
    EscrowNotFunded,
    #[msg("Milestone index is outside the escrow allocation")]
    InvalidMilestoneIndex,
    #[msg("This milestone has already been released")]
    MilestoneAlreadyReleased,
    #[msg("Release amount must equal the recorded milestone allocation")]
    InvalidReleaseAmount,
    #[msg("Release nonce cannot be zero")]
    InvalidNonce,
    #[msg("This release nonce has already been consumed")]
    NonceAlreadyUsed,
    #[msg("No release nonce slots remain")]
    NonceCapacityExceeded,
    #[msg("Release authorization has expired")]
    AuthorizationExpired,
    #[msg("Release authorization expiry is too far in the future")]
    AuthorizationExpiryTooFar,
    #[msg("A valid backend Ed25519 attestation for this exact release is required")]
    InvalidAuthorization,
    #[msg("Escrow has insufficient tracked or on-chain spendable lamports")]
    InsufficientEscrowBalance,
    #[msg("The account rent reserve cannot be spent")]
    RentReserveViolation,
}

#[cfg(test)]
mod rent_reserve_tests {
    use super::effective_rent_reserve;

    #[test]
    fn rent_reserve_never_falls_below_initial_or_current_minimum() {
        assert_eq!(effective_rent_reserve(100, 90), 100);
        assert_eq!(effective_rent_reserve(100, 120), 120);
        assert_eq!(effective_rent_reserve(100, 100), 100);
    }
}
