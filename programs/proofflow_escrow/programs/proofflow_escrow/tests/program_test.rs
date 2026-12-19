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
                phase: 8,
                votes: [1, 1, 2],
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
    let command = |revision, op, client_amount, freelancer_amount, commitment| Command {
        revision,
        epoch: 1,
        op,
        index: 1,
        amount: 0,
        settlement_client_amount: client_amount,
        settlement_freelancer_amount: freelancer_amount,
        commitment,
        valid_until: 150,
    };
    let offer = action(client.pubkey(), command(20, 16, 2, 4, terms_digest(2, 4)));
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
        command(21, 17, 3, 3, terms_digest(3, 3)),
    );
    assert!(submit(&mut context, &[confirm_wrong], &[&freelancer])
        .await
        .is_err());
    let admin_confirm = action(governor.pubkey(), command(21, 17, 2, 4, terms_digest(2, 4)));
    assert!(submit(&mut context, &[admin_confirm], &[&governor])
        .await
        .is_err());
    let confirm = action(
        freelancer.pubkey(),
        command(21, 17, 2, 4, terms_digest(2, 4)),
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

    let mut replay = command(21, 17, 2, 4, terms_digest(2, 4));
    replay.valid_until = 149; // make a fresh transaction carrying the stale revision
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
        command(21, 17, 2, 4, terms_digest(2, 4)),
    );
    redirected.accounts[5].pubkey = governor.pubkey();
    assert!(
        submit(&mut context, &[redirected], &[&freelancer])
            .await
            .is_err(),
        "the destination is bound to the recorded freelancer"
    );

    let close = action(client.pubkey(), command(22, 13, 0, 0, [0; 32]));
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
