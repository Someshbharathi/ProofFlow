use anchor_lang::{AccountDeserialize, AccountSerialize, InstructionData};
use proofflow_escrow::{
    instruction, release_authorization_message, Agreement, Allocation, Command, Council, Escrow,
    EscrowStatus, Milestone, MilestonePaymentStatus, PrincipalVault, ProtocolConfig, CONFIG_SEED,
    ESCROW_SEED,
};
use solana_program::{
    account_info::{next_account_info, AccountInfo},
    entrypoint::ProgramResult,
    hash::hashv,
    instruction::{AccountMeta, Instruction},
    program::invoke,
    pubkey::Pubkey,
    rent::Rent,
    system_program,
    sysvar::{clock::Clock, instructions as instructions_sysvar},
};
use solana_program_test::{processor, BanksClientError, ProgramTest, ProgramTestContext};
use solana_sdk::{
    compute_budget::ComputeBudgetInstruction,
    signature::{Keypair, Signer},
    transaction::Transaction,
};
use std::time::{SystemTime, UNIX_EPOCH};

fn serialize_account<T: AccountSerialize>(account: &T) -> Vec<u8> {
    let mut data = Vec::new();
    account.try_serialize(&mut data).unwrap();
    data
}

fn derive_config(program_id: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], program_id).0
}

fn derive_escrow(program_id: &Pubkey, project_id: &[u8; 32]) -> Pubkey {
    Pubkey::find_program_address(&[ESCROW_SEED, project_id], program_id).0
}

fn valid_ed25519_instruction(authority: &Keypair, message: &[u8]) -> Instruction {
    let public_key_offset = 16_u16;
    let signature_offset = 48_u16;
    let message_offset = 112_u16;
    let message_length = u16::try_from(message.len()).unwrap();
    let signature = authority.sign_message(message);
    let mut data = vec![1, 0];
    data.extend_from_slice(&signature_offset.to_le_bytes());
    data.extend_from_slice(&u16::MAX.to_le_bytes());
    data.extend_from_slice(&public_key_offset.to_le_bytes());
    data.extend_from_slice(&u16::MAX.to_le_bytes());
    data.extend_from_slice(&message_offset.to_le_bytes());
    data.extend_from_slice(&message_length.to_le_bytes());
    data.extend_from_slice(&u16::MAX.to_le_bytes());
    data.extend_from_slice(&authority.pubkey().to_bytes());
    data.extend_from_slice(signature.as_ref());
    data.extend_from_slice(message);
    Instruction {
        program_id: solana_program::ed25519_program::id(),
        accounts: vec![],
        data,
    }
}

fn release_instruction(
    client: Pubkey,
    config: Pubkey,
    escrow: Pubkey,
    freelancer: Pubkey,
    milestone_index: u8,
    amount: u64,
    nonce: [u8; 32],
    expires_at_slot: u64,
) -> Instruction {
    Instruction {
        program_id: proofflow_escrow::ID,
        accounts: vec![
            AccountMeta::new_readonly(client, true),
            AccountMeta::new_readonly(config, false),
            AccountMeta::new(escrow, false),
            AccountMeta::new(freelancer, false),
            AccountMeta::new_readonly(instructions_sysvar::ID, false),
        ],
        data: instruction::ReleaseMilestone {
            milestone_index,
            amount,
            nonce,
            expires_at_slot,
        }
        .data(),
    }
}

fn add_release_fixture(
    test: &mut ProgramTest,
    client: &Keypair,
    authority: Pubkey,
    project_id: [u8; 32],
    actual_lamports: u64,
    stored_reserve: u64,
) -> (Pubkey, Pubkey, Pubkey) {
    let program_id = proofflow_escrow::ID;
    let config_key = derive_config(&program_id);
    let config = ProtocolConfig {
        trusted_release_authority: authority,
        pending_release_authority: Pubkey::default(),
        rotation_not_before_slot: 0,
        initialized_by: client.pubkey(),
        created_at: 1,
        bump: Pubkey::find_program_address(&[CONFIG_SEED], &program_id).1,
    };
    let config_data = serialize_account(&config);
    test.add_account(
        config_key,
        solana_sdk::account::Account {
            lamports: Rent::default().minimum_balance(config_data.len()),
            data: config_data,
            owner: program_id,
            executable: false,
            rent_epoch: 0,
        },
    );

    test.add_account(
        client.pubkey(),
        solana_sdk::account::Account {
            lamports: 10_000_000_000,
            data: vec![],
            owner: system_program::ID,
            executable: false,
            rent_epoch: 0,
        },
    );

    let freelancer = Keypair::new().pubkey();
    let escrow_key = derive_escrow(&program_id, &project_id);
    let escrow = Escrow {
        project_id,
        client: client.pubkey(),
        freelancer,
        total_amount: 1_000,
        deposited_amount: 1_000,
        released_amount: 0,
        milestone_count: 1,
        milestones: vec![Milestone {
            amount: 1_000,
            status: MilestonePaymentStatus::Pending,
        }],
        used_nonces: vec![],
        status: EscrowStatus::Funded,
        created_at: 1,
        rent_reserve: stored_reserve,
        bump: Pubkey::find_program_address(&[ESCROW_SEED, &project_id], &program_id).1,
    };
    let escrow_data = serialize_account(&escrow);
    test.add_account(
        escrow_key,
        solana_sdk::account::Account {
            lamports: actual_lamports,
            data: escrow_data,
            owner: program_id,
            executable: false,
            rent_epoch: 0,
        },
    );
    (config_key, escrow_key, freelancer)
}

fn program_test() -> ProgramTest {
    let mut test = ProgramTest::new(
        "proofflow_escrow",
        proofflow_escrow::ID,
        processor!(process_escrow_instruction),
    );
    test.add_program(
        "malicious_cpi_caller",
        cpi_caller_id(),
        processor!(malicious_cpi_caller),
    );
    test
}

fn process_escrow_instruction<'info>(
    program_id: &Pubkey,
    accounts: &[AccountInfo<'info>],
    instruction_data: &[u8],
) -> ProgramResult {
    // Anchor's generated entry function ties the account slice borrow to each
    // AccountInfo's backing lifetime. ProgramTest's processor type keeps them
    // independent. This temporary view is used synchronously by entry only and
    // is never stored beyond this call.
    let anchored_accounts: &'info [AccountInfo<'info>] =
        unsafe { std::slice::from_raw_parts(accounts.as_ptr(), accounts.len()) };
    proofflow_escrow::entry(program_id, anchored_accounts, instruction_data)
}

fn cpi_caller_id() -> Pubkey {
    Pubkey::new_from_array([77; 32])
}

async fn submit(
    context: &mut ProgramTestContext,
    instructions: &[Instruction],
    signers: &[&Keypair],
) -> Result<(), BanksClientError> {
    let mut all_signers = vec![&context.payer];
    all_signers.extend_from_slice(signers);
    let transaction = Transaction::new_signed_with_payer(
        instructions,
        Some(&context.payer.pubkey()),
        &all_signers,
        context.last_blockhash,
    );
    context.banks_client.process_transaction(transaction).await
}

fn unix_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system clock must be after the Unix epoch")
        .as_secs() as i64
}

async fn advance_fixture_time(context: &mut ProgramTestContext, seconds: u64) {
    let clock = context.banks_client.get_sysvar::<Clock>().await.unwrap();
    // Local ProgramTest banks use the Solana default 400 ms slot duration.
    // Add a margin so a changed fixture slot duration still clears the target time.
    context
        .warp_to_slot(clock.slot + seconds.saturating_mul(3) + 10)
        .expect("controlled local clock warp should succeed");
    let mut clock = context.banks_client.get_sysvar::<Clock>().await.unwrap();
    clock.unix_timestamp = clock.unix_timestamp.saturating_add(seconds as i64);
    context.set_sysvar(&clock);
}

async fn fixture_valid_until(context: &mut ProgramTestContext) -> u64 {
    context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .slot
        + 100
}

#[tokio::test]
async fn release_rejects_balance_below_current_rent_reserve_and_preserves_state() {
    let mut test = program_test();
    let client = Keypair::new();
    let authority = Keypair::new();
    let project_id = [42; 32];
    let current_reserve = Rent::default().minimum_balance(Escrow::SPACE);
    let stored_reserve = current_reserve.saturating_sub(500);
    let initial_balance = current_reserve + 999;
    let (config, escrow, freelancer) = add_release_fixture(
        &mut test,
        &client,
        authority.pubkey(),
        project_id,
        initial_balance,
        stored_reserve,
    );

    let mut context = test.start_with_context().await;
    let slot = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .slot;
    let nonce = [9; 32];
    let message = release_authorization_message(
        &proofflow_escrow::ID,
        &escrow,
        &project_id,
        0,
        1_000,
        &client.pubkey(),
        &freelancer,
        &authority.pubkey(),
        &nonce,
        slot + 20,
    );
    let before_escrow = context
        .banks_client
        .get_account(escrow)
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let before_freelancer = context
        .banks_client
        .get_account(freelancer)
        .await
        .unwrap()
        .map_or(0, |account| account.lamports);
    let tx_result = submit(
        &mut context,
        &[
            valid_ed25519_instruction(&authority, &message),
            release_instruction(
                client.pubkey(),
                config,
                escrow,
                freelancer,
                0,
                1_000,
                nonce,
                slot + 20,
            ),
        ],
        &[&client],
    )
    .await;
    assert!(
        tx_result.is_err(),
        "release must fail if its exact transfer would breach current rent minimum"
    );
    assert_eq!(
        context
            .banks_client
            .get_account(escrow)
            .await
            .unwrap()
            .unwrap()
            .lamports,
        before_escrow
    );
    let after_freelancer = context
        .banks_client
        .get_account(freelancer)
        .await
        .unwrap()
        .map_or(0, |account| account.lamports);
    assert_eq!(after_freelancer, before_freelancer);
}

fn malicious_cpi_caller(
    _program_id: &Pubkey,
    accounts: &[AccountInfo<'_>],
    data: &[u8],
) -> ProgramResult {
    let mut account_iter = accounts.iter();
    let client = next_account_info(&mut account_iter)?;
    let config = next_account_info(&mut account_iter)?;
    let escrow = next_account_info(&mut account_iter)?;
    let freelancer = next_account_info(&mut account_iter)?;
    let instructions = next_account_info(&mut account_iter)?;
    let escrow_program = next_account_info(&mut account_iter)?;
    let ix = Instruction {
        program_id: proofflow_escrow::ID,
        accounts: vec![
            AccountMeta::new_readonly(*client.key, true),
            AccountMeta::new_readonly(*config.key, false),
            AccountMeta::new(*escrow.key, false),
            AccountMeta::new(*freelancer.key, false),
            AccountMeta::new_readonly(*instructions.key, false),
        ],
        data: data.to_vec(),
    };
    invoke(
        &ix,
        &[
            client.clone(),
            config.clone(),
            escrow.clone(),
            freelancer.clone(),
            instructions.clone(),
            escrow_program.clone(),
        ],
    )
}

#[tokio::test]
async fn release_rejects_invocation_through_malicious_cpi() {
    let mut test = program_test();
    let client = Keypair::new();
    let authority = Keypair::new();
    let project_id = [43; 32];
    let current_reserve = Rent::default().minimum_balance(Escrow::SPACE);
    let (config, escrow, freelancer) = add_release_fixture(
        &mut test,
        &client,
        authority.pubkey(),
        project_id,
        current_reserve + 2_000,
        current_reserve,
    );
    let mut context = test.start_with_context().await;
    let slot = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .slot;
    let nonce = [10; 32];
    let message = release_authorization_message(
        &proofflow_escrow::ID,
        &escrow,
        &project_id,
        0,
        1_000,
        &client.pubkey(),
        &freelancer,
        &authority.pubkey(),
        &nonce,
        slot + 20,
    );
    let cpi_data = instruction::ReleaseMilestone {
        milestone_index: 0,
        amount: 1_000,
        nonce,
        expires_at_slot: slot + 20,
    }
    .data();
    let cpi_ix = Instruction {
        program_id: cpi_caller_id(),
        accounts: vec![
            AccountMeta::new_readonly(client.pubkey(), true),
            AccountMeta::new_readonly(config, false),
            AccountMeta::new(escrow, false),
            AccountMeta::new(freelancer, false),
            AccountMeta::new_readonly(instructions_sysvar::ID, false),
            AccountMeta::new_readonly(proofflow_escrow::ID, false),
        ],
        data: cpi_data,
    };
    let before_escrow = context
        .banks_client
        .get_account(escrow)
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let result = submit(
        &mut context,
        &[
            valid_ed25519_instruction(&authority, &message),
            ComputeBudgetInstruction::set_compute_unit_limit(300_000),
            cpi_ix,
        ],
        &[&client],
    )
    .await;
    assert!(
        result.is_err(),
        "CPI must not release even with a valid attestation and Client signature"
    );
    assert_eq!(
        context
            .banks_client
            .get_account(escrow)
            .await
            .unwrap()
            .unwrap()
            .lamports,
        before_escrow
    );
}

#[tokio::test]
async fn mutual_settlement_moves_only_unresolved_principal_to_recorded_participants() {
    const APPEAL: i64 = 14 * 86_400;
    let mut test = program_test();
    let client = Keypair::new();
    let freelancer = Keypair::new();
    let governor = Keypair::new();
    let governors = [
        governor.pubkey(),
        Keypair::new().pubkey(),
        Keypair::new().pubkey(),
    ];
    let arbiters = [
        Keypair::new().pubkey(),
        Keypair::new().pubkey(),
        Keypair::new().pubkey(),
    ];
    let signer = Keypair::new().pubkey();
    let project = [42; 32];
    let reserve = Rent::default().minimum_balance(8);
    let appeal_deadline = unix_now() + APPEAL;
    let (council_key, _) = Pubkey::find_program_address(&[b"council-v2"], &proofflow_escrow::ID);
    let agreement_key = derive_escrow(&proofflow_escrow::ID, &project);
    let (vault_key, _) = Pubkey::find_program_address(
        &[b"vault-v2", agreement_key.as_ref()],
        &proofflow_escrow::ID,
    );
    let council = Council {
        governors,
        arbiters,
        signer,
        pending: Pubkey::default(),
        epoch: 1,
        suspended: false,
        ready_time: 0,
        ready_slot: 0,
    };
    let council_data = serialize_account(&council);
    test.add_account(
        council_key,
        solana_sdk::account::Account {
            lamports: Rent::default().minimum_balance(council_data.len()),
            data: council_data,
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );

    let agreement = Agreement {
        project,
        client: client.pubkey(),
        freelancer: freelancer.pubkey(),
        deadline: i64::MAX,
        reserve,
        revision: 20,
        accepted: true,
        closed: false,
        cancellation: Pubkey::default(),
        items: vec![
            Allocation {
                amount: 4,
                deposited: 4,
                phase: 1,
                ..Default::default()
            },
            Allocation {
                amount: 6,
                deposited: 6,
                phase: 5,
                until: appeal_deadline,
                votes: [1, 0, 0],
                award: 0x80,
                ..Default::default()
            },
        ],
    };
    let agreement_data = serialize_account(&agreement);
    test.add_account(
        agreement_key,
        solana_sdk::account::Account {
            lamports: Rent::default().minimum_balance(agreement_data.len()),
            data: agreement_data,
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );
    let vault_data = serialize_account(&PrincipalVault {});
    assert_eq!(vault_data.len(), 8);
    test.add_account(
        vault_key,
        solana_sdk::account::Account {
            lamports: reserve + 6,
            data: vault_data,
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );
    for wallet in [&client, &freelancer, &governor] {
        test.add_account(
            wallet.pubkey(),
            solana_sdk::account::Account {
                lamports: 10_000_000_000,
                data: vec![],
                owner: system_program::ID,
                executable: false,
                rent_epoch: 0,
            },
        );
    }

    let mut context = test.start_with_context().await;
    advance_fixture_time(&mut context, APPEAL as u64 + 60).await;
    let warped_time = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .unix_timestamp;
    assert!(
        warped_time >= appeal_deadline,
        "local clock did not reach appeal deadline: {warped_time} < {appeal_deadline}"
    );
    let client_before = context
        .banks_client
        .get_account(client.pubkey())
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let freelancer_before = context
        .banks_client
        .get_account(freelancer.pubkey())
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let vault_before = context
        .banks_client
        .get_account(vault_key)
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let terms_digest = |client_amount: u64, freelancer_amount: u64| {
        let client_bytes = client_amount.to_le_bytes();
        let freelancer_bytes = freelancer_amount.to_le_bytes();
        hashv(&[
            b"PROOFFLOW::MUTUAL_SETTLEMENT::V1",
            proofflow_escrow::ID.as_ref(),
            agreement_key.as_ref(),
            &project,
            &[1],
            client.pubkey().as_ref(),
            &client_bytes,
            freelancer.pubkey().as_ref(),
            &freelancer_bytes,
        ])
        .to_bytes()
    };
    let action = |actor: Pubkey, command: Command| Instruction {
        program_id: proofflow_escrow::ID,
        accounts: vec![
            AccountMeta::new(actor, true),
            AccountMeta::new_readonly(council_key, false),
            AccountMeta::new(agreement_key, false),
            AccountMeta::new(vault_key, false),
            AccountMeta::new(client.pubkey(), false),
            AccountMeta::new(freelancer.pubkey(), false),
            AccountMeta::new_readonly(system_program::ID, false),
            AccountMeta::new_readonly(instructions_sysvar::ID, false),
        ],
        data: instruction::LifecycleAction { command }.data(),
    };
    let command =
        |revision, op, client_amount, freelancer_amount, commitment, valid_until| Command {
            revision,
            epoch: 1,
            op,
            index: 1,
            amount: 0,
            settlement_client_amount: client_amount,
            settlement_freelancer_amount: freelancer_amount,
            commitment,
            valid_until,
        };
    let no_quorum = action(
        client.pubkey(),
        command(
            20,
            15,
            0,
            0,
            [0; 32],
            fixture_valid_until(&mut context).await,
        ),
    );
    submit(&mut context, &[no_quorum], &[&client])
        .await
        .unwrap();
    let unresolved_account = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let unresolved = Agreement::try_deserialize(&mut unresolved_account.data.as_slice()).unwrap();
    assert_eq!(
        unresolved.items[1].phase, 8,
        "failed appeal quorum becomes unresolved"
    );
    assert_eq!(
        context
            .banks_client
            .get_account(vault_key)
            .await
            .unwrap()
            .unwrap()
            .lamports,
        reserve + 6,
        "failed quorum must leave all unresolved principal held"
    );
    assert_eq!(
        context
            .banks_client
            .get_account(client.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        client_before,
        "failed quorum must not transfer principal to Client"
    );
    assert_eq!(
        context
            .banks_client
            .get_account(freelancer.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        freelancer_before,
        "failed quorum must not transfer principal to Freelancer"
    );
    let offer = action(
        client.pubkey(),
        command(
            21,
            16,
            2,
            4,
            terms_digest(2, 4),
            fixture_valid_until(&mut context).await,
        ),
    );
    assert!(context
        .banks_client
        .get_account(governor.pubkey())
        .await
        .unwrap()
        .is_some());
    submit(&mut context, &[offer], &[&client]).await.unwrap();
    assert_eq!(
        context
            .banks_client
            .get_account(vault_key)
            .await
            .unwrap()
            .unwrap()
            .lamports,
        vault_before
    );
    assert_eq!(
        context
            .banks_client
            .get_account(client.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        client_before
    );
    assert_eq!(
        context
            .banks_client
            .get_account(freelancer.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        freelancer_before
    );

    let confirm_wrong = action(
        freelancer.pubkey(),
        command(
            22,
            17,
            3,
            3,
            terms_digest(3, 3),
            fixture_valid_until(&mut context).await,
        ),
    );
    assert!(submit(&mut context, &[confirm_wrong], &[&freelancer])
        .await
        .is_err());
    let admin_confirm = action(
        governor.pubkey(),
        command(
            22,
            17,
            2,
            4,
            terms_digest(2, 4),
            fixture_valid_until(&mut context).await,
        ),
    );
    assert!(submit(&mut context, &[admin_confirm], &[&governor])
        .await
        .is_err());
    let confirm = action(
        freelancer.pubkey(),
        command(
            22,
            17,
            2,
            4,
            terms_digest(2, 4),
            fixture_valid_until(&mut context).await,
        ),
    );
    submit(&mut context, &[confirm.clone()], &[&freelancer])
        .await
        .unwrap();
    assert_eq!(
        context
            .banks_client
            .get_account(client.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        client_before + 2
    );
    assert_eq!(
        context
            .banks_client
            .get_account(freelancer.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        freelancer_before + 4
    );
    assert_eq!(
        context
            .banks_client
            .get_account(vault_key)
            .await
            .unwrap()
            .unwrap()
            .lamports,
        reserve
    );

    let mut replay = command(
        22,
        17,
        2,
        4,
        terms_digest(2, 4),
        fixture_valid_until(&mut context).await,
    );
    replay.valid_until -= 1; // force a fresh signed transaction with the same stale revision
    assert!(
        submit(
            &mut context,
            &[action(freelancer.pubkey(), replay)],
            &[&freelancer]
        )
        .await
        .is_err(),
        "a newly signed settlement replay must fail on stale revision"
    );
    let mut redirected = action(
        freelancer.pubkey(),
        command(
            22,
            17,
            2,
            4,
            terms_digest(2, 4),
            fixture_valid_until(&mut context).await,
        ),
    );
    redirected.accounts[5].pubkey = governor.pubkey();
    assert!(
        submit(&mut context, &[redirected], &[&freelancer])
            .await
            .is_err(),
        "the destination is bound to the recorded freelancer"
    );

    let close = action(
        client.pubkey(),
        command(
            23,
            13,
            0,
            0,
            [0; 32],
            fixture_valid_until(&mut context).await,
        ),
    );
    let rent_before_close = context
        .banks_client
        .get_account(client.pubkey())
        .await
        .unwrap()
        .unwrap()
        .lamports;
    submit(&mut context, &[close], &[&client]).await.unwrap();
    assert_eq!(
        context.banks_client.get_account(vault_key).await.unwrap(),
        None
    );
    assert_eq!(
        context
            .banks_client
            .get_account(client.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        rent_before_close + reserve
    );
    let final_agreement = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let decoded = Agreement::try_deserialize(&mut final_agreement.data.as_slice()).unwrap();
    assert!(decoded.closed);
    assert_eq!(
        decoded.items[0].phase, 1,
        "the earlier completed allocation remains unchanged"
    );
    assert_eq!(decoded.items[1].phase, 9);
    assert_eq!(
        decoded
            .items
            .iter()
            .filter(|item| ![1, 2, 9].contains(&item.phase))
            .map(|item| item.deposited)
            .sum::<u64>(),
        0
    );
}

#[tokio::test]
async fn delayed_arbitration_and_unanimous_appeal_preserve_paid_allocations_and_close_exactly() {
    const WEEK: i64 = 7 * 86_400;
    const APPEAL: i64 = 14 * 86_400;
    let mut test = program_test();
    let client = Keypair::new();
    let freelancer = Keypair::new();
    let governors: [Keypair; 3] = std::array::from_fn(|_| Keypair::new());
    let arbiters: [Keypair; 3] = std::array::from_fn(|_| Keypair::new());
    let signer = Keypair::new();
    let project = [55; 32];
    let reserve = Rent::default().minimum_balance(8);
    let (council_key, _) = Pubkey::find_program_address(&[b"council-v2"], &proofflow_escrow::ID);
    let agreement_key = derive_escrow(&proofflow_escrow::ID, &project);
    let (vault_key, _) = Pubkey::find_program_address(
        &[b"vault-v2", agreement_key.as_ref()],
        &proofflow_escrow::ID,
    );
    let council = Council {
        governors: std::array::from_fn(|index| governors[index].pubkey()),
        arbiters: std::array::from_fn(|index| arbiters[index].pubkey()),
        signer: signer.pubkey(),
        pending: Pubkey::default(),
        epoch: 1,
        suspended: false,
        ready_time: 0,
        ready_slot: 0,
    };
    let council_data = serialize_account(&council);
    test.add_account(
        council_key,
        solana_sdk::account::Account {
            lamports: Rent::default().minimum_balance(council_data.len()),
            data: council_data,
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );
    let review_start = unix_now();
    let agreement = Agreement {
        project,
        client: client.pubkey(),
        freelancer: freelancer.pubkey(),
        deadline: review_start - 1,
        reserve,
        revision: 40,
        accepted: true,
        closed: false,
        cancellation: Pubkey::default(),
        items: vec![
            Allocation {
                amount: 4,
                deposited: 4,
                phase: 1,
                ..Default::default()
            },
            Allocation {
                amount: 6,
                deposited: 6,
                phase: 3,
                until: unix_now() + WEEK,
                opened_by: client.pubkey(),
                claim: [7; 32],
                ..Default::default()
            },
        ],
    };
    let agreement_data = serialize_account(&agreement);
    test.add_account(
        agreement_key,
        solana_sdk::account::Account {
            lamports: Rent::default().minimum_balance(agreement_data.len()),
            data: agreement_data,
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );
    let vault_data = serialize_account(&PrincipalVault {});
    test.add_account(
        vault_key,
        solana_sdk::account::Account {
            lamports: reserve + 6,
            data: vault_data,
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );
    let actor_keys = [
        client.pubkey(),
        freelancer.pubkey(),
        signer.pubkey(),
        governors[0].pubkey(),
        governors[1].pubkey(),
        governors[2].pubkey(),
        arbiters[0].pubkey(),
        arbiters[1].pubkey(),
        arbiters[2].pubkey(),
    ];
    for key in actor_keys {
        test.add_account(
            key,
            solana_sdk::account::Account {
                lamports: 10_000_000_000,
                data: vec![],
                owner: system_program::ID,
                executable: false,
                rent_epoch: 0,
            },
        );
    }
    let mut context = test.start_with_context().await;
    let action = |actor: Pubkey, command: Command| Instruction {
        program_id: proofflow_escrow::ID,
        accounts: vec![
            AccountMeta::new(actor, true),
            AccountMeta::new_readonly(council_key, false),
            AccountMeta::new(agreement_key, false),
            AccountMeta::new(vault_key, false),
            AccountMeta::new(client.pubkey(), false),
            AccountMeta::new(freelancer.pubkey(), false),
            AccountMeta::new_readonly(system_program::ID, false),
            AccountMeta::new_readonly(instructions_sysvar::ID, false),
        ],
        data: instruction::LifecycleAction { command }.data(),
    };
    let command = |revision, op, amount, commitment, valid_until| Command {
        revision,
        epoch: 1,
        op,
        index: 1,
        amount,
        settlement_client_amount: 0,
        settlement_freelancer_amount: 0,
        commitment,
        valid_until,
    };
    let early_vote = action(
        arbiters[0].pubkey(),
        command(40, 7, 6, [0; 32], fixture_valid_until(&mut context).await),
    );
    assert!(
        submit(&mut context, &[early_vote], &[&arbiters[0]])
            .await
            .is_err(),
        "panel cannot vote before the dispute response window expires"
    );
    advance_fixture_time(&mut context, WEEK as u64 + 60).await;
    let warped_time = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .unix_timestamp;
    assert!(
        warped_time >= review_start + WEEK,
        "local clock did not reach arbitration deadline: {warped_time}"
    );
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(
            arbiters[0].pubkey(),
            command(40, 7, 6, [0; 32], valid_until),
        )],
        &[&arbiters[0]],
    )
    .await
    .unwrap();
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(
            arbiters[1].pubkey(),
            command(41, 7, 6, [0; 32], valid_until),
        )],
        &[&arbiters[1]],
    )
    .await
    .unwrap();
    let proposed_account = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let proposed = Agreement::try_deserialize(&mut proposed_account.data.as_slice()).unwrap();
    assert_eq!(
        proposed.items[1].phase, 4,
        "two independent votes establish an award"
    );
    assert_eq!(
        proposed.items[0].phase, 1,
        "previous payment remains complete"
    );

    let appealed_at = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .unix_timestamp;
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(
            client.pubkey(),
            command(42, 9, 0, [8; 32], valid_until),
        )],
        &[&client],
    )
    .await
    .unwrap();
    let appealed_account = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let appealed = Agreement::try_deserialize(&mut appealed_account.data.as_slice()).unwrap();
    assert_eq!(
        appealed.items[1].phase, 5,
        "participant appeal freezes the original award"
    );
    assert_eq!(appealed.items[1].until, appealed_at + APPEAL);
    assert_eq!(
        appealed.items[1].votes, [0; 3],
        "appeal requires a fresh independent panel vote"
    );

    for (index, arbiter) in arbiters.iter().enumerate() {
        let revision = 43 + index as u64;
        let valid_until = fixture_valid_until(&mut context).await;
        submit(
            &mut context,
            &[action(
                arbiter.pubkey(),
                command(revision, 7, 6, [0; 32], valid_until),
            )],
            &[arbiter],
        )
        .await
        .unwrap();
    }
    let final_award_account = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let final_award = Agreement::try_deserialize(&mut final_award_account.data.as_slice()).unwrap();
    assert_eq!(final_award.items[1].phase, 4);
    assert_eq!(
        final_award.items[1].votes, [1; 3],
        "appeal outcome requires all three arbiters"
    );
    assert_eq!(
        final_award.items[1].award & 0x80,
        0x80,
        "appeal is one-time"
    );
    assert_eq!(final_award.items[0].phase, 1);

    let client_before = context
        .banks_client
        .get_account(client.pubkey())
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let freelancer_before = context
        .banks_client
        .get_account(freelancer.pubkey())
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(
            client.pubkey(),
            command(46, 10, 6, [0; 32], valid_until),
        )],
        &[&client],
    )
    .await
    .unwrap();
    assert_eq!(
        context
            .banks_client
            .get_account(client.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        client_before + 6
    );
    assert_eq!(
        context
            .banks_client
            .get_account(freelancer.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        freelancer_before
    );
    assert_eq!(
        context
            .banks_client
            .get_account(vault_key)
            .await
            .unwrap()
            .unwrap()
            .lamports,
        reserve
    );
    let rent_before = context
        .banks_client
        .get_account(client.pubkey())
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(
            client.pubkey(),
            command(47, 13, 0, [0; 32], valid_until),
        )],
        &[&client],
    )
    .await
    .unwrap();
    assert_eq!(
        context.banks_client.get_account(vault_key).await.unwrap(),
        None
    );
    assert_eq!(
        context
            .banks_client
            .get_account(client.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        rent_before + reserve
    );
    let closed_account = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let closed = Agreement::try_deserialize(&mut closed_account.data.as_slice()).unwrap();
    assert!(closed.closed);
    assert_eq!(
        closed.items[0].phase, 1,
        "completed payment remains unchanged after later case resolution"
    );
    assert_eq!(closed.items[1].phase, 2);
}

#[tokio::test]
async fn inactivity_response_and_governance_recovery_gate_delayed_panel_transfers() {
    const WEEK: i64 = 7 * 86_400;
    const MONTH: i64 = 30 * 86_400;
    const DAY: u64 = 86_400;
    let mut test = program_test();
    let client = Keypair::new();
    let freelancer = Keypair::new();
    let governors: [Keypair; 3] = std::array::from_fn(|_| Keypair::new());
    let arbiters: [Keypair; 3] = std::array::from_fn(|_| Keypair::new());
    let signer = Keypair::new();
    let replacement_signer = Keypair::new();
    let project = [56; 32];
    let deadline = unix_now() + 20;
    let reserve = Rent::default().minimum_balance(8);
    let (council_key, _) = Pubkey::find_program_address(&[b"council-v2"], &proofflow_escrow::ID);
    let agreement_key = derive_escrow(&proofflow_escrow::ID, &project);
    let (vault_key, _) = Pubkey::find_program_address(
        &[b"vault-v2", agreement_key.as_ref()],
        &proofflow_escrow::ID,
    );
    let council = Council {
        governors: std::array::from_fn(|index| governors[index].pubkey()),
        arbiters: std::array::from_fn(|index| arbiters[index].pubkey()),
        signer: signer.pubkey(),
        pending: Pubkey::default(),
        epoch: 1,
        suspended: false,
        ready_time: 0,
        ready_slot: 0,
    };
    let council_data = serialize_account(&council);
    test.add_account(
        council_key,
        solana_sdk::account::Account {
            lamports: Rent::default().minimum_balance(council_data.len()),
            data: council_data,
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );
    let agreement = Agreement {
        project,
        client: client.pubkey(),
        freelancer: freelancer.pubkey(),
        deadline,
        reserve,
        revision: 50,
        accepted: true,
        closed: false,
        cancellation: Pubkey::default(),
        items: vec![Allocation {
            amount: 6,
            deposited: 6,
            phase: 0,
            ..Default::default()
        }],
    };
    let agreement_data = serialize_account(&agreement);
    test.add_account(
        agreement_key,
        solana_sdk::account::Account {
            lamports: Rent::default().minimum_balance(agreement_data.len()),
            data: agreement_data,
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );
    test.add_account(
        vault_key,
        solana_sdk::account::Account {
            lamports: reserve + 6,
            data: serialize_account(&PrincipalVault {}),
            owner: proofflow_escrow::ID,
            executable: false,
            rent_epoch: 0,
        },
    );
    let actor_keys = [
        client.pubkey(),
        freelancer.pubkey(),
        signer.pubkey(),
        replacement_signer.pubkey(),
        governors[0].pubkey(),
        governors[1].pubkey(),
        governors[2].pubkey(),
        arbiters[0].pubkey(),
        arbiters[1].pubkey(),
        arbiters[2].pubkey(),
    ];
    for key in actor_keys {
        test.add_account(
            key,
            solana_sdk::account::Account {
                lamports: 10_000_000_000,
                data: vec![],
                owner: system_program::ID,
                executable: false,
                rent_epoch: 0,
            },
        );
    }
    let mut context = test.start_with_context().await;
    let action =
        |actor: Pubkey, revision, epoch, op, amount, commitment, valid_until| Instruction {
            program_id: proofflow_escrow::ID,
            accounts: vec![
                AccountMeta::new(actor, true),
                AccountMeta::new_readonly(council_key, false),
                AccountMeta::new(agreement_key, false),
                AccountMeta::new(vault_key, false),
                AccountMeta::new(client.pubkey(), false),
                AccountMeta::new(freelancer.pubkey(), false),
                AccountMeta::new_readonly(system_program::ID, false),
                AccountMeta::new_readonly(instructions_sysvar::ID, false),
            ],
            data: instruction::LifecycleAction {
                command: Command {
                    revision,
                    epoch,
                    op,
                    index: 0,
                    amount,
                    settlement_client_amount: 0,
                    settlement_freelancer_amount: 0,
                    commitment,
                    valid_until,
                },
            }
            .data(),
        };
    let govern = |first: &Keypair, second: &Keypair, epoch, op, next: Pubkey| Instruction {
        program_id: proofflow_escrow::ID,
        accounts: vec![
            AccountMeta::new_readonly(first.pubkey(), true),
            AccountMeta::new_readonly(second.pubkey(), true),
            AccountMeta::new(council_key, false),
        ],
        data: instruction::Govern { epoch, op, next }.data(),
    };
    let too_early = action(
        freelancer.pubkey(),
        50,
        1,
        11,
        0,
        [9; 32],
        fixture_valid_until(&mut context).await,
    );
    assert!(
        submit(&mut context, &[too_early], &[&freelancer])
            .await
            .is_err(),
        "inactivity challenge cannot start before the recorded agreement deadline"
    );
    advance_fixture_time(&mut context, 60).await;
    let challenge_at = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .unix_timestamp;
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(
            freelancer.pubkey(),
            50,
            1,
            11,
            0,
            [9; 32],
            valid_until,
        )],
        &[&freelancer],
    )
    .await
    .unwrap();
    let inactive_account = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let inactive = Agreement::try_deserialize(&mut inactive_account.data.as_slice()).unwrap();
    assert_eq!(inactive.items[0].phase, 6);
    assert_eq!(inactive.items[0].until, challenge_at + MONTH);

    let response_at = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .unix_timestamp;
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(client.pubkey(), 51, 1, 6, 0, [10; 32], valid_until)],
        &[&client],
    )
    .await
    .unwrap();
    let response_account = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let response = Agreement::try_deserialize(&mut response_account.data.as_slice()).unwrap();
    assert_eq!(
        response.items[0].phase, 3,
        "timely participant response enters dispute review"
    );
    assert_eq!(response.items[0].until, response_at + WEEK);

    advance_fixture_time(&mut context, WEEK as u64 + 60).await;
    let invalid_suspension = govern(&governors[0], &governors[0], 1, 0, Pubkey::default());
    assert!(
        submit(&mut context, &[invalid_suspension], &[&governors[0]])
            .await
            .is_err(),
        "one governor cannot satisfy the independent suspension quorum"
    );
    submit(
        &mut context,
        &[govern(
            &governors[0],
            &governors[1],
            1,
            0,
            Pubkey::default(),
        )],
        &[&governors[0], &governors[1]],
    )
    .await
    .unwrap();
    let suspended = context
        .banks_client
        .get_account(council_key)
        .await
        .unwrap()
        .unwrap();
    let suspended = Council::try_deserialize(&mut suspended.data.as_slice()).unwrap();
    assert!(suspended.suspended);
    let current_slot = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .slot;
    let suspended_vote = action(
        arbiters[0].pubkey(),
        52,
        2,
        7,
        6,
        [0; 32],
        current_slot + 100,
    );
    assert!(
        submit(&mut context, &[suspended_vote], &[&arbiters[0]])
            .await
            .is_err(),
        "suspension blocks arbiter transfers at the contract boundary"
    );

    submit(
        &mut context,
        &[govern(
            &governors[0],
            &governors[1],
            2,
            1,
            replacement_signer.pubkey(),
        )],
        &[&governors[0], &governors[1]],
    )
    .await
    .unwrap();
    let pending_account = context
        .banks_client
        .get_account(council_key)
        .await
        .unwrap()
        .unwrap();
    let pending = Council::try_deserialize(&mut pending_account.data.as_slice()).unwrap();
    let early_recovery = govern(
        &governors[0],
        &governors[1],
        3,
        2,
        replacement_signer.pubkey(),
    );
    assert!(
        submit(
            &mut context,
            &[early_recovery],
            &[&governors[0], &governors[1]]
        )
        .await
        .is_err(),
        "recovery cannot bypass the configured signer-rotation delay"
    );
    let now = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .unix_timestamp;
    advance_fixture_time(&mut context, (pending.ready_time - now).max(0) as u64 + DAY).await;
    submit(
        &mut context,
        &[govern(
            &governors[0],
            &governors[1],
            3,
            2,
            replacement_signer.pubkey(),
        )],
        &[&governors[0], &governors[1]],
    )
    .await
    .unwrap();
    let recovered = context
        .banks_client
        .get_account(council_key)
        .await
        .unwrap()
        .unwrap();
    let recovered = Council::try_deserialize(&mut recovered.data.as_slice()).unwrap();
    assert!(!recovered.suspended);
    assert_eq!(recovered.signer, replacement_signer.pubkey());

    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(
            arbiters[0].pubkey(),
            52,
            4,
            7,
            6,
            [0; 32],
            valid_until,
        )],
        &[&arbiters[0]],
    )
    .await
    .unwrap();
    let valid_until = context
        .banks_client
        .get_sysvar::<Clock>()
        .await
        .unwrap()
        .slot
        + 100;
    submit(
        &mut context,
        &[action(
            arbiters[1].pubkey(),
            53,
            4,
            7,
            6,
            [0; 32],
            valid_until,
        )],
        &[&arbiters[1]],
    )
    .await
    .unwrap();
    let awarded_account = context
        .banks_client
        .get_account(agreement_key)
        .await
        .unwrap()
        .unwrap();
    let awarded = Agreement::try_deserialize(&mut awarded_account.data.as_slice()).unwrap();
    assert_eq!(
        awarded.items[0].phase, 4,
        "recovered quorum can issue an award"
    );
    let client_before = context
        .banks_client
        .get_account(client.pubkey())
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let vault_before = context
        .banks_client
        .get_account(vault_key)
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let early_execute = action(client.pubkey(), 54, 4, 10, 6, [0; 32], valid_until);
    assert!(
        submit(&mut context, &[early_execute], &[&client])
            .await
            .is_err(),
        "an award cannot transfer before its notice period ends"
    );
    advance_fixture_time(&mut context, WEEK as u64 + 60).await;
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(client.pubkey(), 54, 4, 10, 6, [0; 32], valid_until)],
        &[&client],
    )
    .await
    .unwrap();
    assert_eq!(
        context
            .banks_client
            .get_account(client.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        client_before + 6
    );
    assert_eq!(
        context
            .banks_client
            .get_account(vault_key)
            .await
            .unwrap()
            .unwrap()
            .lamports,
        reserve
    );
    assert_eq!(vault_before, reserve + 6);
    let rent_before = context
        .banks_client
        .get_account(client.pubkey())
        .await
        .unwrap()
        .unwrap()
        .lamports;
    let valid_until = fixture_valid_until(&mut context).await;
    submit(
        &mut context,
        &[action(client.pubkey(), 55, 4, 13, 0, [0; 32], valid_until)],
        &[&client],
    )
    .await
    .unwrap();
    assert_eq!(
        context.banks_client.get_account(vault_key).await.unwrap(),
        None
    );
    assert_eq!(
        context
            .banks_client
            .get_account(client.pubkey())
            .await
            .unwrap()
            .unwrap()
            .lamports,
        rent_before + reserve
    );
}
