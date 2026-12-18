use crate::{
    verify_prior_ed25519_attestation, verify_program_upgrade_authority, ESCROW_SEED,
    MAX_AUTH_VALIDITY_SLOTS,
};
use anchor_lang::prelude::*;
use anchor_lang::solana_program::{hash::hashv, instruction::get_stack_height, system_program};
use anchor_lang::system_program::{transfer, Transfer};
use solana_curve25519::edwards::{validate_edwards, PodEdwardsPoint};

const WEEK: i64 = 7 * 86400;
const MONTH: i64 = 30 * 86400;
const APPEAL_RESOLUTION: i64 = 14 * 86400;
// The high bit is reserved in the existing serialized award byte so that
// already-created Agreement accounts retain their Borsh layout.
const APPEAL_USED: u8 = 0x80;
const SETTLEMENT_OFFERED: u8 = 0x40;
const AWARD_MASK: u8 = 0x3f;
const COUNCIL: &[u8] = b"council-v2";
const VAULT: &[u8] = b"vault-v2";

#[error_code(offset = 7000)]
pub enum PolicyError {
    Unauthorized,
    InvalidTerms,
    Stale,
    InvalidState,
    WrongAmount,
    Window,
    Suspended,
    Balance,
    DuplicateVote,
}
pub fn direct() -> Result<()> {
    require!(get_stack_height() == 1, PolicyError::Unauthorized);
    Ok(())
}
fn distinct(keys: &[Pubkey]) -> Result<()> {
    for (i, key) in keys.iter().enumerate() {
        require!(
            *key != Pubkey::default()
                && validate_edwards(&PodEdwardsPoint(key.to_bytes()))
                && !keys[..i].contains(key),
            PolicyError::InvalidTerms
        );
    }
    Ok(())
}
#[account]
#[derive(InitSpace)]
pub struct Council {
    pub governors: [Pubkey; 3],
    pub arbiters: [Pubkey; 3],
    pub signer: Pubkey,
    pub pending: Pubkey,
    pub epoch: u64,
    pub suspended: bool,
    pub ready_time: i64,
    pub ready_slot: u64,
}

#[derive(Accounts)]
pub struct SetupCouncil<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init,payer=authority,space=8+Council::INIT_SPACE,seeds=[COUNCIL],bump)]
    pub council: Account<'info, Council>,
    /// CHECK: validated against loader and program id
    #[account(address=crate::ID)]
    pub executable: UncheckedAccount<'info>,
    /// CHECK: checked against upgrade authority and ProgramData PDA
    pub program_data: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}
pub fn setup(
    ctx: Context<SetupCouncil>,
    governors: [Pubkey; 3],
    arbiters: [Pubkey; 3],
    signer: Pubkey,
) -> Result<()> {
    direct()?;
    verify_program_upgrade_authority(
        &ctx.accounts.executable,
        &ctx.accounts.program_data,
        &ctx.accounts.authority.key(),
    )?;
    distinct(
        &[
            governors.as_slice(),
            arbiters.as_slice(),
            &[signer, ctx.accounts.authority.key()],
        ]
        .concat(),
    )?;
    let c = &mut ctx.accounts.council;
    c.governors = governors;
    c.arbiters = arbiters;
    c.signer = signer;
    c.epoch = 1;
    Ok(())
}
#[derive(Accounts)]
pub struct Govern<'info> {
    pub first: Signer<'info>,
    pub second: Signer<'info>,
    #[account(mut,seeds=[COUNCIL],bump)]
    pub council: Account<'info, Council>,
}
impl Council {
    pub fn govern(
        &mut self,
        a: Pubkey,
        b: Pubkey,
        epoch: u64,
        op: u8,
        next: Pubkey,
        now: i64,
        slot: u64,
    ) -> Result<()> {
        require!(
            a != b && self.governors.contains(&a) && self.governors.contains(&b),
            PolicyError::Unauthorized
        );
        require!(self.epoch == epoch, PolicyError::Stale);
        match op {
            0 => {
                self.suspended = true;
                self.pending = Pubkey::default();
            }
            1 => {
                require!(self.pending == Pubkey::default(), PolicyError::InvalidState);
                distinct(
                    &[
                        self.governors.as_slice(),
                        self.arbiters.as_slice(),
                        &[self.signer, next],
                    ]
                    .concat(),
                )?;
                self.pending = next;
                self.ready_time = now.checked_add(86400).ok_or(PolicyError::Window)?;
                self.ready_slot = slot.checked_add(150).ok_or(PolicyError::Window)?;
            }
            2 => {
                require!(
                    next != Pubkey::default()
                        && next == self.pending
                        && now >= self.ready_time
                        && slot >= self.ready_slot,
                    PolicyError::Window
                );
                self.signer = next;
                self.pending = Pubkey::default();
                self.suspended = false;
            }
            3 => {
                require!(
                    next == self.pending && next != Pubkey::default(),
                    PolicyError::InvalidState
                );
                self.pending = Pubkey::default();
            }
            _ => return err!(PolicyError::InvalidState),
        }
        self.epoch = epoch.checked_add(1).ok_or(PolicyError::Stale)?;
        Ok(())
    }
}
#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace, Default)]
pub struct Allocation {
    pub amount: u64,
    pub deposited: u64,
    pub phase: u8,
    pub until: i64,
    pub opened_by: Pubkey,
    pub claim: [u8; 32],
    pub votes: [u8; 3],
    pub award: u8,
    pub response: [u8; 32],
}
const OPEN: u8 = 0;
const PAID: u8 = 1;
const RETURNED: u8 = 2;
const DISPUTE: u8 = 3;
const PROPOSED: u8 = 4;
const APPEAL: u8 = 5;
const INACTIVE: u8 = 6;
const REVIEW: u8 = 7;
const UNRESOLVED: u8 = 8;
const SETTLED: u8 = 9;

fn settlement_digest(
    project: &[u8; 32],
    client: Pubkey,
    freelancer: Pubkey,
    x: &Command,
) -> [u8; 32] {
    let (escrow, _) = Pubkey::find_program_address(&[ESCROW_SEED, project.as_ref()], &crate::ID);
    let client_amount = x.settlement_client_amount.to_le_bytes();
    let freelancer_amount = x.settlement_freelancer_amount.to_le_bytes();
    hashv(&[
        b"PROOFFLOW::MUTUAL_SETTLEMENT::V1",
        crate::ID.as_ref(),
        escrow.as_ref(),
        project.as_ref(),
        &[x.index],
        client.as_ref(),
        &client_amount,
        freelancer.as_ref(),
        &freelancer_amount,
    ])
    .to_bytes()
}

#[account]
#[derive(InitSpace)]
pub struct Agreement {
    pub project: [u8; 32],
    pub client: Pubkey,
    pub freelancer: Pubkey,
    pub deadline: i64,
    pub reserve: u64,
    pub revision: u64,
    pub accepted: bool,
    pub closed: bool,
    pub cancellation: Pubkey,
    #[max_len(32)]
    pub items: Vec<Allocation>,
}
#[account]
pub struct PrincipalVault {}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct Terms {
    pub project: [u8; 32],
    pub freelancer: Pubkey,
    pub deadline: i64,
    pub amounts: Vec<u64>,
    pub epoch: u64,
    pub valid_until: u64,
    pub nonce: [u8; 32],
}
#[derive(Accounts)]
#[instruction(terms:Terms)]
pub struct OpenAgreement<'info> {
    #[account(mut)]
    pub client: Signer<'info>,
    #[account(seeds=[COUNCIL],bump)]
    pub council: Account<'info, Council>,
    // Occupy the same project PDA as v1 permanently. No parallel v1 or reopening after closure.
    #[account(init,payer=client,space=8+Agreement::INIT_SPACE,seeds=[ESCROW_SEED,terms.project.as_ref()],bump)]
    pub agreement: Box<Account<'info, Agreement>>,
    #[account(init,payer=client,space=8,seeds=[VAULT,agreement.key().as_ref()],bump)]
    pub vault: Account<'info, PrincipalVault>,
    pub system_program: Program<'info, System>,
    /// CHECK: constrained instructions sysvar
    #[account(address=anchor_lang::solana_program::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,
}
fn attest(
    c: &Council,
    ix: &AccountInfo,
    actor: Pubkey,
    project: &[u8; 32],
    tag: u8,
    encoded: &[u8],
) -> Result<()> {
    let digest = hashv(&[
        b"PROOFFLOW::LOCAL::V2",
        &[tag],
        crate::ID.as_ref(),
        actor.as_ref(),
        project,
        encoded,
    ]);
    verify_prior_ed25519_attestation(ix, &c.signer, &digest.to_bytes())
}
fn fresh(slot: u64, until: u64) -> Result<()> {
    require!(
        until > slot && until - slot <= MAX_AUTH_VALIDITY_SLOTS,
        PolicyError::Window
    );
    Ok(())
}
pub fn open(ctx: Context<OpenAgreement>, terms: Terms) -> Result<()> {
    direct()?;
    let c = &ctx.accounts.council;
    let clock = Clock::get()?;
    let client = ctx.accounts.client.key();
    fresh(clock.slot, terms.valid_until)?;
    require!(
        !c.suspended && c.epoch == terms.epoch,
        PolicyError::Suspended
    );
    distinct(
        &[
            c.governors.as_slice(),
            c.arbiters.as_slice(),
            &[client, terms.freelancer, c.signer],
        ]
        .concat(),
    )?;
    require!(
        terms.deadline > clock.unix_timestamp
            && terms.nonce != [0; 32]
            && terms.project != [0; 32]
            && (1..=32).contains(&terms.amounts.len())
            && terms.amounts.iter().all(|v| *v > 0),
        PolicyError::InvalidTerms
    );
    terms
        .amounts
        .iter()
        .try_fold(0u64, |s, v| s.checked_add(*v))
        .ok_or(PolicyError::Balance)?;
    attest(
        c,
        &ctx.accounts.instructions,
        client,
        &terms.project,
        0,
        &terms.try_to_vec()?,
    )?;
    let a = &mut ctx.accounts.agreement;
    a.project = terms.project;
    a.client = client;
    a.freelancer = terms.freelancer;
    a.deadline = terms.deadline;
    a.revision = 1;
    a.reserve = Rent::get()?.minimum_balance(8);
    require!(
        ctx.accounts.vault.to_account_info().lamports() == a.reserve,
        PolicyError::Balance
    );
    a.items = terms
        .amounts
        .into_iter()
        .map(|amount| Allocation {
            amount,
            ..Default::default()
        })
        .collect();
    Ok(())
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct Command {
    pub revision: u64,
    pub epoch: u64,
    pub op: u8,
    pub index: u8,
    pub amount: u64,
    pub settlement_client_amount: u64,
    pub settlement_freelancer_amount: u64,
    pub commitment: [u8; 32],
    pub valid_until: u64,
}
#[derive(Accounts)]
pub struct Act<'info> {
    #[account(mut)]
    pub actor: Signer<'info>,
    #[account(seeds=[COUNCIL],bump)]
    pub council: Account<'info, Council>,
    #[account(mut,seeds=[ESCROW_SEED,agreement.project.as_ref()],bump)]
    pub agreement: Box<Account<'info, Agreement>>,
    #[account(mut,seeds=[VAULT,agreement.key().as_ref()],bump)]
    pub vault: Account<'info, PrincipalVault>,
    /// CHECK: immutable original signer and payer
    #[account(mut,address=agreement.client)]
    pub client: UncheckedAccount<'info>,
    /// CHECK: immutable freelancer
    #[account(mut,address=agreement.freelancer)]
    pub freelancer: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: constrained instructions sysvar
    #[account(address=anchor_lang::solana_program::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,
}
#[derive(Debug, PartialEq)]
pub enum Flow {
    None,
    In(u64),
    Pay(u64),
    Refund(u64),
    Settlement { client: u64, freelancer: u64 },
    Close,
}
impl Agreement {
    fn principal(&self) -> Result<u64> {
        let mut sum = 0u64;
        for item in &self.items {
            require!(
                item.deposited <= item.amount
                    && (item.phase != PAID || item.deposited == item.amount),
                PolicyError::Balance
            );
            if !matches!(item.phase, PAID | RETURNED | SETTLED) {
                sum = sum
                    .checked_add(item.deposited)
                    .ok_or(PolicyError::Balance)?;
            }
        }
        Ok(sum)
    }
    fn apply(&mut self, c: &Council, actor: Pubkey, x: &Command, now: i64) -> Result<Flow> {
        require!(
            !self.closed && self.revision == x.revision && c.epoch == x.epoch,
            PolicyError::Stale
        );
        let participant = actor == self.client || actor == self.freelancer;
        let voter = c.arbiters.iter().position(|key| *key == actor);
        require!(
            if matches!(x.op, 7 | 8) {
                voter.is_some() && !participant && !c.suspended
            } else {
                participant
            },
            PolicyError::Unauthorized
        );
        if matches!(x.op, 0..=2) {
            require!(
                !c.suspended && ![self.client, self.freelancer].contains(&c.signer),
                PolicyError::Suspended
            );
            require!(now < self.deadline, PolicyError::Window);
        }
        require!(
            self.accepted || matches!(x.op, 0 | 3 | 4 | 13 | 14),
            PolicyError::InvalidState
        );
        require!(
            (x.index as usize) < self.items.len(),
            PolicyError::InvalidTerms
        );
        let mut flow = Flow::None;
        let principal = self.principal()?;
        let funded = self
            .items
            .iter()
            .all(|i| i.deposited == i.amount || matches!(i.phase, RETURNED | SETTLED));
        let held = self.items.iter().any(|i| {
            matches!(
                i.phase,
                DISPUTE | PROPOSED | APPEAL | INACTIVE | REVIEW | UNRESOLVED
            )
        });
        let expected_settlement_digest =
            settlement_digest(&self.project, self.client, self.freelancer, x);
        let i = &mut self.items[x.index as usize];
        match x.op {
            0 => {
                require!(
                    actor == self.freelancer && !self.accepted,
                    PolicyError::Unauthorized
                );
                self.accepted = true;
            }
            1 => {
                require!(actor == self.client, PolicyError::Unauthorized);
                require!(x.amount > 0, PolicyError::WrongAmount);
                let mut left = x.amount;
                for entry in &mut self.items {
                    if left == 0 {
                        break;
                    }
                    if matches!(entry.phase, PAID | RETURNED | SETTLED)
                        || entry.amount == entry.deposited
                    {
                        continue;
                    }
                    require!(entry.phase == OPEN, PolicyError::InvalidState);
                    let take = left.min(entry.amount - entry.deposited);
                    entry.deposited += take;
                    left -= take;
                }
                require!(left == 0, PolicyError::WrongAmount);
                flow = Flow::In(x.amount);
            }
            2 => {
                require!(
                    actor == self.client && x.commitment != [0; 32],
                    PolicyError::Unauthorized
                );
                require!(
                    funded && i.phase == OPEN && i.amount == x.amount,
                    PolicyError::WrongAmount
                );
                i.phase = PAID;
                flow = Flow::Pay(i.amount);
            }
            3 | 4 => {
                require!(
                    !held && self.items.iter().any(|j| j.phase == OPEN),
                    PolicyError::InvalidState
                );
                require!(x.amount == principal, PolicyError::WrongAmount);
                if x.op == 3 {
                    require!(
                        self.cancellation == Pubkey::default(),
                        PolicyError::DuplicateVote
                    );
                    self.cancellation = actor;
                } else {
                    require!(
                        self.cancellation != Pubkey::default() && self.cancellation != actor,
                        PolicyError::Unauthorized
                    );
                    for j in &mut self.items {
                        if j.phase == OPEN {
                            j.phase = RETURNED;
                        }
                    }
                    flow = Flow::Refund(principal);
                }
            }
            5 | 11 => {
                require!(
                    i.phase == OPEN && i.deposited > 0 && x.commitment != [0; 32],
                    PolicyError::InvalidState
                );
                let inactive = x.op == 11;
                require!(!inactive || now >= self.deadline, PolicyError::Window);
                i.opened_by = actor;
                i.claim = x.commitment;
                i.phase = if inactive { INACTIVE } else { DISPUTE };
                i.until = now
                    .checked_add(if inactive { MONTH } else { WEEK })
                    .ok_or(PolicyError::Window)?;
            }
            6 => {
                require!(
                    matches!(i.phase, DISPUTE | INACTIVE)
                        && now < i.until
                        && actor != i.opened_by
                        && i.response == [0; 32]
                        && x.commitment != [0; 32],
                    PolicyError::InvalidState
                );
                i.response = x.commitment;
                if i.phase == INACTIVE {
                    i.phase = DISPUTE;
                    i.until = now.checked_add(WEEK).ok_or(PolicyError::Window)?;
                }
            }
            7 | 8 => {
                // REVIEW is the terminal phase used by the previous local program
                // revision. Retain the vote path so an upgrade can recover those holds.
                let appeal_review = i.phase == APPEAL;
                require!(
                    if appeal_review {
                        now < i.until
                    } else {
                        matches!(i.phase, DISPUTE | REVIEW) && now >= i.until
                    },
                    PolicyError::Window
                );
                let choice = x.op - 6;
                require!(
                    x.amount == i.deposited && (choice == 1 || i.deposited == i.amount),
                    PolicyError::WrongAmount
                );
                let seat = voter.ok_or(PolicyError::Unauthorized)?;
                require!(i.votes[seat] == 0, PolicyError::DuplicateVote);
                i.votes[seat] = choice;
                let votes_for_choice = i.votes.iter().filter(|vote| **vote == choice).count();
                if appeal_review {
                    // Appeal review is deliberately unanimous. A split panel or an
                    // unavailable arbiter cannot turn the original award into a transfer.
                    if votes_for_choice == 3 {
                        i.phase = PROPOSED;
                        i.award = choice | APPEAL_USED;
                        i.until = now;
                    }
                } else if votes_for_choice >= 2 {
                    i.phase = PROPOSED;
                    i.award = choice;
                    i.until = now.checked_add(WEEK).ok_or(PolicyError::Window)?;
                }
            }
            9 => {
                require!(
                    i.phase == PROPOSED
                        && now < i.until
                        && x.commitment != [0; 32]
                        && i.award & APPEAL_USED == 0,
                    PolicyError::Window
                );
                i.award |= APPEAL_USED;
                i.votes = [0; 3];
                i.phase = APPEAL;
                i.until = now
                    .checked_add(APPEAL_RESOLUTION)
                    .ok_or(PolicyError::Window)?;
            }
            10 => {
                require!(i.phase == PROPOSED && now >= i.until, PolicyError::Window);
                let award = i.award & AWARD_MASK;
                require!(
                    x.amount == i.deposited
                        && (award == 1 || award == 2)
                        && i.votes.iter().filter(|vote| **vote == award).count()
                            >= if i.award & APPEAL_USED != 0 { 3 } else { 2 },
                    PolicyError::WrongAmount
                );
                if award == 1 {
                    i.phase = RETURNED;
                    flow = Flow::Refund(i.deposited);
                } else {
                    require!(i.deposited == i.amount, PolicyError::WrongAmount);
                    i.phase = PAID;
                    flow = Flow::Pay(i.amount);
                }
            }
            15 => {
                require!(i.phase == APPEAL && now >= i.until, PolicyError::Window);
                require!(
                    i.votes.iter().filter(|vote| **vote == 1).count() != 3
                        && i.votes.iter().filter(|vote| **vote == 2).count() != 3,
                    PolicyError::InvalidState
                );
                // Fail closed: record that quorum failed without changing principal
                // ownership or enabling a governor/admin transfer.
                i.phase = UNRESOLVED;
            }
            16 => {
                require!(
                    i.phase == UNRESOLVED && x.amount == 0,
                    PolicyError::InvalidState
                );
                require!(
                    x.settlement_client_amount
                        .checked_add(x.settlement_freelancer_amount)
                        == Some(i.deposited)
                        && i.deposited > 0
                        && x.commitment == expected_settlement_digest,
                    PolicyError::WrongAmount
                );
                // Offers remain unresolved and non-transferring until the other
                // recorded participant signs the identical destination and split.
                // The deadline is no longer used once the allocation is unresolved.
                // Preserve both case commitments and the recorded panel votes.
                i.until = x.settlement_client_amount as i64;
                i.opened_by = actor;
                i.award |= SETTLEMENT_OFFERED;
            }
            17 => {
                require!(
                    i.phase == UNRESOLVED
                        && i.award & SETTLEMENT_OFFERED != 0
                        && actor != i.opened_by
                        && x.amount == 0,
                    PolicyError::InvalidState
                );
                require!(
                    (i.until as u64) == x.settlement_client_amount
                        && i.deposited.checked_sub(i.until as u64)
                            == Some(x.settlement_freelancer_amount)
                        && x.settlement_client_amount
                            .checked_add(x.settlement_freelancer_amount)
                            == Some(i.deposited)
                        && x.commitment == expected_settlement_digest,
                    PolicyError::WrongAmount
                );
                i.phase = SETTLED;
                flow = Flow::Settlement {
                    client: x.settlement_client_amount,
                    freelancer: x.settlement_freelancer_amount,
                };
            }
            12 => {
                require!(i.phase == INACTIVE && now >= i.until, PolicyError::Window);
                // Escalation starts an ordinary arbitration review after the inactivity
                // notice period. Keep one final response window before the panel votes.
                i.phase = DISPUTE;
                i.until = now.checked_add(WEEK).ok_or(PolicyError::Window)?;
            }
            14 => {
                require!(
                    self.cancellation != Pubkey::default(),
                    PolicyError::InvalidState
                );
            }
            13 => {
                require!(
                    principal == 0
                        && !held
                        && self
                            .items
                            .iter()
                            .all(|item| matches!(item.phase, PAID | RETURNED | SETTLED)),
                    PolicyError::InvalidState
                );
                self.closed = true;
                flow = Flow::Close;
            }
            _ => return err!(PolicyError::InvalidTerms),
        }
        // Any intervening action invalidates the pending cancellation, including a release.
        if x.op != 3 {
            self.cancellation = Pubkey::default();
        }
        self.revision = self.revision.checked_add(1).ok_or(PolicyError::Stale)?;
        Ok(flow)
    }
}
fn check_balance(total: u64, reserve: u64, principal: u64, closing: bool) -> Result<()> {
    let tracked = reserve.checked_add(principal).ok_or(PolicyError::Balance)?;
    require!(
        total >= tracked && (!closing || (total == reserve && principal == 0)),
        PolicyError::Balance
    );
    Ok(())
}
pub fn act(ctx: Context<Act>, x: Command) -> Result<()> {
    direct()?;
    let clock = Clock::get()?;
    fresh(clock.slot, x.valid_until)?;
    let accounts = ctx.accounts;
    let actor = accounts.actor.key();
    let a = &mut accounts.agreement;
    let c = &accounts.council;
    if x.op == 2 {
        attest(
            c,
            &accounts.instructions,
            actor,
            &a.project,
            1,
            &x.try_to_vec()?,
        )?;
    }
    let before = a.principal()?;
    let vault = &accounts.vault;
    let reserve = a.reserve;
    require!(
        reserve >= Rent::get()?.minimum_balance(8),
        PolicyError::Balance
    );
    check_balance(vault.get_lamports(), reserve, before, false)?;
    let flow = a.apply(c, actor, &x, clock.unix_timestamp)?;
    let after = a.principal()?;
    match flow {
        Flow::In(amount) => {
            require!(
                before.checked_add(amount) == Some(after),
                PolicyError::Balance
            );
            transfer(
                CpiContext::new(
                    accounts.system_program.to_account_info(),
                    Transfer {
                        from: accounts.actor.to_account_info(),
                        to: vault.to_account_info(),
                    },
                ),
                amount,
            )?;
        }
        Flow::Pay(amount) | Flow::Refund(amount) => {
            require!(
                after.checked_add(amount) == Some(before),
                PolicyError::Balance
            );
            let dest = if matches!(flow, Flow::Pay(_)) {
                &accounts.freelancer
            } else {
                &accounts.client
            };
            require_keys_eq!(*dest.owner, system_program::ID, PolicyError::Unauthorized);
            vault.sub_lamports(amount)?;
            dest.add_lamports(amount)?;
        }
        Flow::Settlement { client, freelancer } => {
            let amount = client.checked_add(freelancer).ok_or(PolicyError::Balance)?;
            require!(
                after.checked_add(amount) == Some(before),
                PolicyError::Balance
            );
            require_keys_eq!(
                *accounts.client.owner,
                system_program::ID,
                PolicyError::Unauthorized
            );
            require_keys_eq!(
                *accounts.freelancer.owner,
                system_program::ID,
                PolicyError::Unauthorized
            );
            vault.sub_lamports(amount)?;
            accounts.client.add_lamports(client)?;
            accounts.freelancer.add_lamports(freelancer)?;
        }
        Flow::Close => {
            check_balance(vault.get_lamports(), reserve, after, true)?;
            return vault.close(accounts.client.to_account_info());
        }
        Flow::None => require!(before == after, PolicyError::Balance),
    }
    check_balance(vault.get_lamports(), reserve, after, false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use solana_sdk::signature::Signer as _;
    fn fixture() -> (Agreement, Council) {
        let a = Agreement {
            project: [1; 32],
            client: solana_sdk::signature::Keypair::new().pubkey(),
            freelancer: solana_sdk::signature::Keypair::new().pubkey(),
            deadline: 100,
            reserve: 7,
            revision: 1,
            accepted: true,
            closed: false,
            cancellation: Pubkey::default(),
            items: vec![
                Allocation {
                    amount: 4,
                    deposited: 4,
                    ..Default::default()
                },
                Allocation {
                    amount: 6,
                    deposited: 6,
                    ..Default::default()
                },
            ],
        };
        let c = Council {
            governors: std::array::from_fn(|_| solana_sdk::signature::Keypair::new().pubkey()),
            arbiters: std::array::from_fn(|_| solana_sdk::signature::Keypair::new().pubkey()),
            signer: solana_sdk::signature::Keypair::new().pubkey(),
            pending: Pubkey::default(),
            epoch: 1,
            suspended: false,
            ready_time: 0,
            ready_slot: 0,
        };
        (a, c)
    }
    fn command(revision: u64, op: u8, index: u8, amount: u64) -> Command {
        Command {
            revision,
            epoch: 1,
            op,
            index,
            amount,
            settlement_client_amount: 0,
            settlement_freelancer_amount: 0,
            commitment: [2; 32],
            valid_until: 100,
        }
    }
    fn run(
        a: &mut Agreement,
        c: &Council,
        key: Pubkey,
        op: u8,
        index: u8,
        amount: u64,
        now: i64,
    ) -> Result<Flow> {
        let before = a.principal()?;
        let cmd = command(a.revision, op, index, amount);
        // Mirror runtime rollback on failure.
        let mut next = Agreement::try_from_slice(&a.try_to_vec()?)?;
        let flow = next.apply(c, key, &cmd, now)?;
        let after = next.principal()?;
        match flow {
            Flow::In(v) => assert_eq!(before + v, after),
            Flow::Refund(v) | Flow::Pay(v) => assert_eq!(after + v, before),
            Flow::Settlement { client, freelancer } => {
                assert_eq!(after + client + freelancer, before)
            }
            _ => assert_eq!(before, after),
        }
        *a = next;
        Ok(flow)
    }
    fn run_settlement(
        a: &mut Agreement,
        c: &Council,
        actor: Pubkey,
        op: u8,
        client: u64,
        freelancer: u64,
    ) -> Result<Flow> {
        let cmd = Command {
            revision: a.revision,
            epoch: c.epoch,
            op,
            index: 1,
            amount: 0,
            settlement_client_amount: client,
            settlement_freelancer_amount: freelancer,
            commitment: [0; 32],
            valid_until: 100,
        };
        let mut cmd = cmd;
        cmd.commitment = settlement_digest(&a.project, a.client, a.freelancer, &cmd);
        let before = a.principal()?;
        let mut next = Agreement::try_from_slice(&a.try_to_vec()?)?;
        let flow = next.apply(c, actor, &cmd, 0)?;
        let after = next.principal()?;
        match flow {
            Flow::Settlement { client, freelancer } => {
                assert_eq!(after + client + freelancer, before)
            }
            _ => assert_eq!(before, after),
        }
        *a = next;
        Ok(flow)
    }
    #[test]
    fn cancellation_race_and_refund() {
        let (mut a, c) = fixture();
        let (p, f) = (a.client, a.freelancer);
        assert!(run(&mut a, &c, c.governors[0], 3, 0, 10, 1).is_err());
        assert!(run(&mut a, &c, p, 3, 0, 11, 1).is_err());
        run(&mut a, &c, p, 3, 0, 10, 1).unwrap();
        assert!(run(&mut a, &c, p, 4, 0, 10, 1).is_err());
        let stale = command(a.revision, 4, 0, 10);
        assert_eq!(run(&mut a, &c, p, 2, 0, 4, 1).unwrap(), Flow::Pay(4));
        assert!(a.apply(&c, f, &stale, 2).is_err());
        assert!(run(&mut a, &c, f, 4, 0, 6, 2).is_err());
        run(&mut a, &c, f, 3, 0, 6, 2).unwrap();
        let pay = command(a.revision, 2, 1, 6);
        assert_eq!(run(&mut a, &c, p, 4, 0, 6, 2).unwrap(), Flow::Refund(6));
        assert!(a.apply(&c, p, &pay, 3).is_err());
        assert!(run(&mut a, &c, p, 4, 0, 6, 3).is_err());
        assert_eq!(a.items[0].phase, PAID);
        assert_eq!(run(&mut a, &c, p, 13, 0, 0, 3).unwrap(), Flow::Close);
        assert!(run(&mut a, &c, p, 13, 0, 0, 3).is_err());
    }
    #[test]
    fn all_partial_deposits_conserve_principal() {
        for total in 0..=10 {
            let (mut a, c) = fixture();
            let (p, f) = (a.client, a.freelancer);
            for i in &mut a.items {
                i.deposited = 0;
            }
            for _ in 0..total {
                run(&mut a, &c, p, 1, 0, 1, 1).unwrap();
            }
            assert!(run(&mut a, &c, p, 1, 0, 11 - total, 1).is_err());
            assert!(run(&mut a, &c, p, 2, 0, 3, 1).is_err());
            assert!(run(&mut a, &c, f, 13, 0, 0, 1).is_err());
            run(&mut a, &c, p, 3, 0, total, 101).unwrap();
            assert_eq!(
                run(&mut a, &c, f, 4, 0, total, 102).unwrap(),
                Flow::Refund(total)
            );
            assert_eq!(a.principal().unwrap(), 0);
        }
    }
    #[test]
    fn dispute_quorum_and_bounded_unanimous_appeal() {
        for choice in [7, 8] {
            let (mut a, c) = fixture();
            let (p, f) = (a.client, a.freelancer);
            let [one, two, three] = c.arbiters;
            // A previously completed allocation is immutable through a later appeal.
            a.items[0].phase = PAID;
            run(&mut a, &c, f, 5, 1, 0, 0).unwrap();
            assert!(run(&mut a, &c, p, 2, 1, 6, 1).is_err());
            assert!(run(&mut a, &c, p, 3, 0, 10, 1).is_err());
            assert!(run(&mut a, &c, p, 13, 0, 0, 1).is_err());
            assert!(run(&mut a, &c, one, choice, 1, 6, WEEK - 1).is_err());
            run(&mut a, &c, p, 6, 1, 0, WEEK - 1).unwrap();
            assert!(run(&mut a, &c, p, 6, 1, 0, WEEK).is_err());
            assert!(run(&mut a, &c, p, choice, 1, 6, WEEK).is_err());
            assert!(run(&mut a, &c, one, choice, 1, 7, WEEK).is_err());
            run(&mut a, &c, one, choice, 1, 6, WEEK).unwrap();
            assert!(run(&mut a, &c, one, choice, 1, 6, WEEK).is_err());
            run(&mut a, &c, three, 15 - choice, 1, 6, WEEK).unwrap();
            assert!(run(&mut a, &c, p, 10, 1, 6, MONTH).is_err());
            run(&mut a, &c, two, choice, 1, 6, WEEK).unwrap();
            let appeal_at = 2 * WEEK - 1;
            let principal_before_appeal = a.principal().unwrap();
            run(&mut a, &c, p, 9, 1, 0, appeal_at).unwrap();
            assert_eq!(a.items[1].phase, APPEAL);
            assert_eq!(a.items[1].until, appeal_at + APPEAL_RESOLUTION);
            assert_eq!(a.items[1].votes, [0; 3]);
            assert_ne!(a.items[1].award & APPEAL_USED, 0);
            assert_eq!(a.items[0].phase, PAID);
            assert_eq!(a.principal().unwrap(), principal_before_appeal);
            assert!(run(&mut a, &c, p, 9, 1, 0, appeal_at + 1).is_err());
            assert!(run(&mut a, &c, f, 7, 1, 6, appeal_at + 1).is_err());
            let final_choice = 15 - choice;
            run(&mut a, &c, one, final_choice, 1, 6, appeal_at + 1).unwrap();
            assert!(run(&mut a, &c, one, final_choice, 1, 6, appeal_at + 1).is_err());
            run(&mut a, &c, two, final_choice, 1, 6, appeal_at + 2).unwrap();
            assert_eq!(a.items[1].phase, APPEAL);
            assert!(run(&mut a, &c, f, 10, 1, 6, appeal_at + 2).is_err());
            run(&mut a, &c, three, final_choice, 1, 6, appeal_at + 3).unwrap();
            assert_eq!(a.items[1].phase, PROPOSED);
            assert_eq!(a.items[1].until, appeal_at + 3);
            assert_eq!(a.items[1].award & AWARD_MASK, final_choice - 6);
            assert_ne!(a.items[1].award & APPEAL_USED, 0);
            assert!(run(&mut a, &c, p, 9, 1, 0, appeal_at + 3).is_err());
            assert_eq!(
                run(&mut a, &c, f, 10, 1, 6, appeal_at + 3).unwrap(),
                if choice == 7 {
                    Flow::Pay(6)
                } else {
                    Flow::Refund(6)
                }
            );
            assert_eq!(
                a.items[0].phase, PAID,
                "appeal settlement must preserve a completed payment"
            );
            assert_eq!(a.principal().unwrap(), 0);
        }
    }

    #[test]
    fn failed_appeal_quorum_becomes_non_transferring_unresolved_hold() {
        let (mut a, c) = fixture();
        let (p, f) = (a.client, a.freelancer);
        let [one, two, _] = c.arbiters;
        run(&mut a, &c, f, 5, 1, 0, 0).unwrap();
        for arbiter in [one, two] {
            run(&mut a, &c, arbiter, 7, 1, 6, WEEK).unwrap();
        }
        run(&mut a, &c, p, 9, 1, 0, 2 * WEEK - 1).unwrap();
        let appeal_deadline = a.items[1].until;
        let principal = a.principal().unwrap();
        run(&mut a, &c, one, 7, 1, 6, 2 * WEEK).unwrap();
        assert!(run(&mut a, &c, f, 15, 1, 0, appeal_deadline - 1).is_err());
        assert!(run(&mut a, &c, f, 10, 1, 6, appeal_deadline).is_err());
        assert_eq!(
            run(&mut a, &c, p, 15, 1, 0, appeal_deadline).unwrap(),
            Flow::None
        );
        assert_eq!(a.items[1].phase, UNRESOLVED);
        assert_eq!(a.principal().unwrap(), principal);
        assert!(run(&mut a, &c, f, 9, 1, 0, appeal_deadline + 1).is_err());
        assert!(run(&mut a, &c, p, 13, 0, 0, appeal_deadline + 1).is_err());
        assert!(run(&mut a, &c, one, 8, 1, 6, appeal_deadline + 1).is_err());
    }

    #[test]
    fn mutual_settlement_requires_counterparty_exact_terms_and_conserves_unresolved_principal() {
        let (mut a, c) = fixture();
        let (client, freelancer) = (a.client, a.freelancer);
        a.items[0].phase = PAID;
        a.items[0].deposited = a.items[0].amount;
        a.items[1].phase = UNRESOLVED;
        a.items[1].deposited = 6;
        a.items[1].until = 123456;
        a.items[1].claim = [7; 32];
        a.items[1].response = [8; 32];
        a.items[1].votes = [1, 1, 2];
        a.items[1].award = 1 | APPEAL_USED;
        let hold = a.principal().unwrap();
        assert_eq!(hold, 6);

        assert!(run_settlement(&mut a, &c, c.arbiters[0], 16, 2, 4).is_err());
        assert!(run_settlement(&mut a, &c, c.governors[0], 16, 2, 4).is_err());
        assert_eq!(
            run_settlement(&mut a, &c, client, 16, 2, 4).unwrap(),
            Flow::None
        );
        assert_eq!(a.items[1].phase, UNRESOLVED);
        assert_eq!(a.principal().unwrap(), hold);
        assert_eq!(a.items[1].claim, [7; 32]);
        assert_eq!(a.items[1].response, [8; 32]);
        assert_eq!(a.items[1].votes, [1, 1, 2]);
        assert!(run_settlement(&mut a, &c, client, 17, 2, 4).is_err());
        assert!(run_settlement(&mut a, &c, freelancer, 17, 3, 3).is_err());
        assert!(run(&mut a, &c, client, 13, 0, 0, 0).is_err());

        assert_eq!(
            run_settlement(&mut a, &c, freelancer, 17, 2, 4).unwrap(),
            Flow::Settlement {
                client: 2,
                freelancer: 4
            }
        );
        assert_eq!(a.items[1].phase, SETTLED);
        assert_eq!(a.principal().unwrap(), 0);
        assert_eq!(a.items[0].phase, PAID);
        assert!(run_settlement(&mut a, &c, freelancer, 17, 2, 4).is_err());
        assert_eq!(run(&mut a, &c, client, 13, 0, 0, 0).unwrap(), Flow::Close);
    }

    #[test]
    fn settlement_offer_can_be_replaced_but_noncooperation_keeps_the_hold() {
        let (mut a, c) = fixture();
        a.items[1].phase = UNRESOLVED;
        a.items[1].deposited = 6;
        let (client, freelancer) = (a.client, a.freelancer);
        run_settlement(&mut a, &c, client, 16, 1, 5).unwrap();
        assert_eq!(
            run_settlement(&mut a, &c, freelancer, 16, 4, 2).unwrap(),
            Flow::None
        );
        assert_eq!(a.items[1].until as u64, 4);
        assert!(run_settlement(&mut a, &c, freelancer, 17, 4, 2).is_err());
        assert_eq!(a.principal().unwrap(), 10);
        assert!(run(&mut a, &c, client, 13, 0, 0, 0).is_err());
    }

    #[test]
    fn partially_settled_allocation_does_not_block_later_funding_or_release() {
        let (mut a, c) = fixture();
        let (client, freelancer) = (a.client, a.freelancer);
        a.items[0].phase = PAID;
        a.items[1].phase = UNRESOLVED;
        a.items[1].deposited = 3;
        a.items.push(Allocation {
            amount: 5,
            ..Default::default()
        });
        run_settlement(&mut a, &c, client, 16, 1, 2).unwrap();
        run_settlement(&mut a, &c, freelancer, 17, 1, 2).unwrap();
        assert_eq!(run(&mut a, &c, client, 1, 0, 5, 1).unwrap(), Flow::In(5));
        assert_eq!(run(&mut a, &c, client, 2, 2, 5, 1).unwrap(), Flow::Pay(5));
        assert_eq!(a.items[0].phase, PAID);
        assert_eq!(a.items[1].phase, SETTLED);
        assert_eq!(a.items[2].phase, PAID);
        assert_eq!(a.principal().unwrap(), 0);
    }

    #[test]
    fn governance_suspension_disables_direct_arbiter_votes() {
        let (mut a, mut c) = fixture();
        a.items[1].phase = DISPUTE;
        a.items[1].deposited = 6;
        a.items[1].until = 0;
        c.suspended = true;
        assert!(run(&mut a, &c, c.arbiters[0], 7, 1, 6, 1).is_err());
        assert_eq!(a.items[1].votes, [0; 3]);
    }

    #[test]
    fn split_appeal_panel_never_awards_on_a_two_member_coalition() {
        let (mut a, c) = fixture();
        let (p, f) = (a.client, a.freelancer);
        let [one, two, three] = c.arbiters;
        run(&mut a, &c, f, 5, 1, 0, 0).unwrap();
        for arbiter in [one, two] {
            run(&mut a, &c, arbiter, 7, 1, 6, WEEK).unwrap();
        }
        run(&mut a, &c, p, 9, 1, 0, 2 * WEEK - 1).unwrap();
        let decision_time = 2 * WEEK;
        let principal = a.principal().unwrap();
        run(&mut a, &c, one, 8, 1, 6, decision_time).unwrap();
        run(&mut a, &c, two, 8, 1, 6, decision_time + 1).unwrap();
        run(&mut a, &c, three, 7, 1, 6, decision_time + 2).unwrap();
        assert_eq!(a.items[1].phase, APPEAL);
        assert_eq!(a.principal().unwrap(), principal);
        assert!(run(&mut a, &c, f, 10, 1, 6, decision_time + 2).is_err());
        assert_eq!(a.items[1].votes, [2, 2, 1]);
    }
    #[test]
    fn partial_award_expiry_and_inactivity() {
        let (mut a, c) = fixture();
        let (p, f) = (a.client, a.freelancer);
        a.items[1].deposited = 1;
        assert!(run(&mut a, &c, p, 1, 0, 1, 100).is_err());
        assert!(run(&mut a, &c, p, 11, 0, 0, 99).is_err());
        run(&mut a, &c, p, 11, 0, 0, 100).unwrap();
        assert!(run(&mut a, &c, p, 12, 0, 0, 100 + MONTH - 1).is_err());
        run(&mut a, &c, f, 12, 0, 0, 100 + MONTH).unwrap();
        assert_eq!(a.items[0].phase, DISPUTE);
        assert_eq!(a.items[0].until, 100 + MONTH + WEEK);
        assert_eq!(a.principal().unwrap(), 5);
        run(&mut a, &c, f, 5, 1, 0, 100 + MONTH).unwrap();
        assert!(run(&mut a, &c, c.arbiters[0], 8, 1, 1, 100 + MONTH + WEEK).is_err());
        assert!(run(&mut a, &c, c.arbiters[0], 7, 0, 4, 100 + MONTH + WEEK - 1).is_err());
        run(&mut a, &c, f, 6, 0, 0, 100 + MONTH + WEEK - 1).unwrap();
        run(&mut a, &c, c.arbiters[0], 7, 0, 4, 100 + MONTH + WEEK).unwrap();
        run(&mut a, &c, c.arbiters[1], 7, 0, 4, 100 + MONTH + WEEK).unwrap();
        assert_eq!(a.items[0].phase, PROPOSED);
        assert_eq!(
            run(&mut a, &c, p, 10, 0, 4, 100 + MONTH + 2 * WEEK).unwrap(),
            Flow::Refund(4)
        );
        assert_eq!(a.principal().unwrap(), 1);

        // A prior revision wrote REVIEW after inactivity escalation. The current
        // program must still allow the registered panel to resolve that allocation.
        let (mut legacy, c) = fixture();
        let legacy_freelancer = legacy.freelancer;
        legacy.items[0].phase = REVIEW;
        legacy.items[0].until = 100 + MONTH;
        for arbiter in [c.arbiters[0], c.arbiters[1]] {
            run(&mut legacy, &c, arbiter, 7, 0, 4, 100 + MONTH).unwrap();
        }
        assert_eq!(legacy.items[0].phase, PROPOSED);
        assert_eq!(
            run(
                &mut legacy,
                &c,
                legacy_freelancer,
                10,
                0,
                4,
                100 + MONTH + WEEK
            )
            .unwrap(),
            Flow::Refund(4)
        );
    }
    #[test]
    fn governors_cannot_pay_or_bypass_rotation_delay() {
        let (mut a, mut c) = fixture();
        let [g, h, _] = c.governors;
        let next = anchor_lang::solana_program::system_program::ID;
        let next = (1u8..255)
            .map(|n| Pubkey::new_from_array([n; 32]))
            .find(|k| k.is_on_curve() && *k != next)
            .unwrap();
        assert!(c.govern(g, g, 1, 0, next, 0, 0).is_err());
        assert!(c.govern(g, a.client, 1, 1, next, 0, 0).is_err());
        assert!(run(&mut a, &c, g, 2, 0, 4, 0).is_err());
        c.govern(g, h, 1, 0, next, 0, 0).unwrap();
        let mut cmd = command(1, 2, 0, 4);
        cmd.epoch = 2;
        assert!(a.apply(&c, a.client, &cmd, 1).is_err());
        c.govern(g, h, 2, 1, next, 0, 0).unwrap();
        assert!(c.govern(g, h, 3, 2, next, 86399, 150).is_err());
        assert!(c.govern(g, h, 3, 2, next, 86400, 149).is_err());
        c.govern(g, h, 3, 2, next, 86400, 150).unwrap();
        assert_eq!(c.signer, next);
        assert!(!c.suspended);
        assert!(c.govern(g, h, 3, 2, next, 86400, 150).is_err());
    }
    #[test]
    fn reserve_dust_and_signature_windows() {
        assert!(check_balance(10, 7, 4, false).is_err());
        assert!(check_balance(8, 7, 0, true).is_err());
        assert!(check_balance(7, 7, 0, true).is_ok());
        assert!(check_balance(u64::MAX, 7, u64::MAX, false).is_err());
        assert!(fresh(10, 10).is_err());
        assert!(fresh(10, 160).is_ok());
        assert!(fresh(10, 161).is_err());
    }
}
