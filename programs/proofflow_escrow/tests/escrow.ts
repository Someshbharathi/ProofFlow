import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { expect } from "chai";
import fs from "node:fs";
import {
  Ed25519Program,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { randomBytes } from "crypto";
import path from "node:path";
import nacl from "tweetnacl";

const releaseDomain = Buffer.from("PROOFFLOW::ESCROW::RELEASE_MILESTONE::V1\0", "utf8");
const initializeDomain = Buffer.from("PROOFFLOW::ESCROW::INITIALIZE_V1\0", "utf8");

type EscrowAccountData = {
  projectId: number[];
  client: PublicKey;
  freelancer: PublicKey;
  totalAmount: anchor.BN;
  depositedAmount: anchor.BN;
  releasedAmount: anchor.BN;
  rentReserve: anchor.BN;
  milestoneCount: number;
  milestones: Array<{ amount: anchor.BN; status: object }>;
  bump: number;
  usedNonces: unknown[];
  status: object;
};

type ProtocolConfigData = {
  trustedReleaseAuthority: PublicKey;
  pendingReleaseAuthority: PublicKey;
  rotationNotBeforeSlot: anchor.BN;
};

describe("proofflow_escrow", () => {
  if (!process.env.ANCHOR_PROVIDER_URL || !process.env.ANCHOR_WALLET) {
    throw new Error("Anchor integration tests require an explicit loopback RPC and disposable local wallet.");
  }
  const provider = anchor.AnchorProvider.env();
  const endpoint = new URL(provider.connection.rpcEndpoint);
  if (endpoint.protocol !== "http:" || !["127.0.0.1", "localhost", "::1"].includes(endpoint.hostname)) {
    throw new Error("Anchor integration tests are restricted to an HTTP loopback validator.");
  }
  const walletPath = path.resolve(process.env.ANCHOR_WALLET);
  const disposableKeyRoot = `${path.resolve(__dirname, "../../../supabase/.temp")}${path.sep}`;
  if (!walletPath.toLowerCase().startsWith(disposableKeyRoot.toLowerCase())) {
    throw new Error("Anchor integration tests require a wallet under the project-scoped disposable key directory.");
  }
  anchor.setProvider(provider);
  const workspace = anchor.workspace as unknown as Record<string, Program<anchor.Idl>>;
  const program = workspace.ProofflowEscrow;
  const accountClients = program.account as unknown as {
    escrow: { fetch(address: PublicKey): Promise<EscrowAccountData> };
    protocolConfig: {
      fetch(address: PublicKey): Promise<ProtocolConfigData>;
      fetchNullable(address: PublicKey): Promise<ProtocolConfigData | null>;
    };
  };
  const client = provider.wallet.publicKey;
  // Reuse the disposable local backend attestor so this suite never leaves a random signer in a persistent test ledger.
  const initialReleaseAuthority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../../../supabase/.temp/flow-mvp/keys/attestor.json"), "utf8"),
  )));
  let releaseAuthority = initialReleaseAuthority;

  function configPda() {
    return PublicKey.findProgramAddressSync([Buffer.from("config")], program.programId)[0];
  }

  function programDataPda() {
    return PublicKey.findProgramAddressSync(
      [program.programId.toBuffer()],
      new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"),
    )[0];
  }

  function governanceAccounts(upgradeAuthority = client) {
    return {
      upgradeAuthority,
      config: configPda(),
      program: program.programId,
      programData: programDataPda(),
    };
  }

  before(async () => {
    const currentConfig = await accountClients.protocolConfig.fetchNullable(configPda());
    if (currentConfig) {
      expect(currentConfig.initializedBy.equals(client)).to.equal(true);
      expect(currentConfig.trustedReleaseAuthority.equals(initialReleaseAuthority.publicKey)).to.equal(true);
      return;
    }
    const unauthorizedInitializer = Keypair.generate();
    const airdrop = await provider.connection.requestAirdrop(
      unauthorizedInitializer.publicKey,
      LAMPORTS_PER_SOL,
    );
    await provider.connection.confirmTransaction(airdrop, "confirmed");
    await expectFailure(
      program.methods.initializeConfig(releaseAuthority.publicKey)
        .accounts({
          upgradeAuthority: unauthorizedInitializer.publicKey,
          config: configPda(),
          program: program.programId,
          programData: PublicKey.findProgramAddressSync(
            [program.programId.toBuffer()],
            new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"),
          )[0],
          systemProgram: SystemProgram.programId,
        })
        .signers([unauthorizedInitializer])
        .rpc(),
      "UnauthorizedConfigInitializer",
    );
    await program.methods.initializeConfig(releaseAuthority.publicKey)
      .accounts({ ...governanceAccounts(), systemProgram: SystemProgram.programId })
      .rpc();
  });

  type Fixture = { projectId: Uint8Array; escrow: PublicKey; freelancer: PublicKey };

  function newProjectId() {
    return new Uint8Array(randomBytes(32));
  }

  function deriveEscrow(projectId: Uint8Array) {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("escrow"), Buffer.from(projectId)],
      program.programId,
    )[0];
  }

  async function expectFailure(action: Promise<unknown>, message?: string) {
    let failed = false;
    try {
      await action;
    } catch (error) {
      failed = true;
      if (message) expect(String(error)).to.include(message);
    }
    expect(failed, "Expected the instruction to fail").to.equal(true);
  }

  async function prepareInitialization(
    projectId: Uint8Array,
    total: number | anchor.BN,
    allocations: Array<number | anchor.BN>,
    freelancer = Keypair.generate().publicKey,
    clientAccount = client,
    authority = releaseAuthority,
  ) {
    const escrow = deriveEscrow(projectId);
    const nonce = new Uint8Array(randomBytes(32));
    const expiry = (await provider.connection.getSlot()) + 100;
    const amounts = allocations.map((amount) => new anchor.BN(amount));
    const totalAmount = new anchor.BN(total);
    const message = Buffer.concat([
      initializeDomain,
      program.programId.toBuffer(),
      escrow.toBuffer(),
      Buffer.from(projectId),
      clientAccount.toBuffer(),
      freelancer.toBuffer(),
      totalAmount.toArrayLike(Buffer, "le", 8),
      Buffer.from([amounts.length]),
      ...amounts.map((amount) => amount.toArrayLike(Buffer, "le", 8)),
      authority.publicKey.toBuffer(),
      Buffer.from(nonce),
      new anchor.BN(expiry).toArrayLike(Buffer, "le", 8),
    ]);
    const ed25519 = Ed25519Program.createInstructionWithPublicKey({
      publicKey: authority.publicKey.toBytes(),
      message,
      signature: nacl.sign.detached(message, authority.secretKey),
    });
    const initialize = await program.methods
      .initializeEscrow(
        Array.from(projectId),
        freelancer,
        totalAmount,
        amounts,
        Array.from(nonce),
        new anchor.BN(expiry),
      )
      .accounts({
        client: clientAccount,
        config: configPda(),
        escrow,
        systemProgram: SystemProgram.programId,
        instructions: SYSVAR_INSTRUCTIONS_PUBKEY,
      })
      .instruction();
    return { escrow, freelancer, ed25519, initialize };
  }

  async function initialize(
    projectId: Uint8Array,
    total: number | anchor.BN,
    allocations: Array<number | anchor.BN>,
    freelancer = Keypair.generate().publicKey,
    clientAccount = client,
    additionalSigners: Keypair[] = [],
  ) {
    const prepared = await prepareInitialization(projectId, total, allocations, freelancer, clientAccount);
    await provider.sendAndConfirm(
      new Transaction().add(prepared.ed25519, prepared.initialize),
      additionalSigners,
    );
    return { projectId, escrow: prepared.escrow, freelancer: prepared.freelancer } satisfies Fixture;
  }

  async function createFunded(allocations: number[]): Promise<Fixture> {
    const projectId = newProjectId();
    const total = allocations.reduce((sum, amount) => sum + amount, 0);
    const fixture = await initialize(projectId, total, allocations);

    // Ensure the Freelancer account is rent-exempt before it receives a release.
    const rentExemptMinimum =
      await provider.connection.getMinimumBalanceForRentExemption(0);

    const airdropSignature = await provider.connection.requestAirdrop(
      fixture.freelancer,
      rentExemptMinimum,
    );

    await provider.connection.confirmTransaction(
      airdropSignature,
      "confirmed",
    );

    // Deposit funds into the escrow.
    await program.methods.depositEscrow(new anchor.BN(total))
      .accounts({
        client,
        config: configPda(),
        escrow: fixture.escrow,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    return fixture;
  }

  function authorizationMessage(
    fixture: Fixture,
    milestoneIndex: number,
    amount: number,
    nonce: Uint8Array,
    expiresAtSlot: number,
  ) {
    return Buffer.concat([
      releaseDomain,
      program.programId.toBuffer(),
      fixture.escrow.toBuffer(),
      Buffer.from(fixture.projectId),
      Buffer.from([milestoneIndex]),
      new anchor.BN(amount).toArrayLike(Buffer, "le", 8),
      client.toBuffer(),
      fixture.freelancer.toBuffer(),
      releaseAuthority.publicKey.toBuffer(),
      Buffer.from(nonce),
      new anchor.BN(expiresAtSlot).toArrayLike(Buffer, "le", 8),
    ]);
  }

  async function releaseInstructions(options: {
    releaseFixture: Fixture;
    signedFixture?: Fixture;
    index: number;
    amount: number;
    nonce?: Uint8Array;
    expiry?: number;
    authority?: Keypair;
    signedNonce?: Uint8Array;
    invalidSignature?: boolean;
    clientAccount?: PublicKey;
    freelancerAccount?: PublicKey;
  }) {
    const nonce = options.nonce ?? new Uint8Array(randomBytes(32));
    const expiry = options.expiry ?? (await provider.connection.getSlot()) + 100;
    const signedFixture = options.signedFixture ?? options.releaseFixture;
    const authority = options.authority ?? releaseAuthority;
    const message = authorizationMessage(
      signedFixture,
      options.index,
      options.amount,
      options.signedNonce ?? nonce,
      expiry,
    );
    const signature = options.invalidSignature
      ? nacl.sign.detached(message, Keypair.generate().secretKey)
      : nacl.sign.detached(message, authority.secretKey);
    const ed25519 = Ed25519Program.createInstructionWithPublicKey({
      publicKey: authority.publicKey.toBytes(),
      message,
      signature,
    });
    const release = await program.methods
      .releaseMilestone(options.index, new anchor.BN(options.amount), Array.from(nonce), new anchor.BN(expiry))
      .accounts({
        client: options.clientAccount ?? client,
        config: configPda(),
        escrow: options.releaseFixture.escrow,
        freelancer: options.freelancerAccount ?? options.releaseFixture.freelancer,
        instructions: SYSVAR_INSTRUCTIONS_PUBKEY,
      })
      .instruction();
    return { ed25519, release, nonce, expiry };
  }

  async function sendRelease(
    instructions: { ed25519: ReturnType<typeof Ed25519Program.createInstructionWithPublicKey>; release: TransactionInstruction },
    additionalSigners: Keypair[] = [],
  ) {
    const transaction = new Transaction().add(instructions.ed25519, instructions.release);
    return provider.sendAndConfirm(transaction, additionalSigners);
  }

  it("initializes a valid escrow and persists its release authority and allocations", async () => {
    const projectId = newProjectId();
    const fixture = await initialize(projectId, 1_000_000, [400_000, 600_000]);
    const account = await accountClients.escrow.fetch(fixture.escrow);
    expect(account.projectId).to.deep.equal(Array.from(projectId));
    expect(account.client.equals(client)).to.equal(true);
    expect(account.freelancer.equals(fixture.freelancer)).to.equal(true);
    expect(account.totalAmount.toNumber()).to.equal(1_000_000);
    expect(account.releasedAmount.toNumber()).to.equal(0);
    expect(account.milestoneCount).to.equal(2);
    expect(account.milestones.map((milestone: { amount: anchor.BN }) => milestone.amount.toNumber()))
      .to.deep.equal([400_000, 600_000]);
    expect(account.bump).to.equal(PublicKey.findProgramAddressSync(
      [Buffer.from("escrow"), Buffer.from(projectId)], program.programId,
    )[1]);
    expect(account.usedNonces).to.have.length(0);
  });

  it("rejects allocations that do not equal the total", async () => {
    const projectId = newProjectId();
    await expectFailure(initialize(projectId, 1_000, [300, 600]), "AllocationMismatch");
  });

  it("rejects initialization without the purported Client signature", async () => {
    const projectId = newProjectId();
    const stranger = Keypair.generate();
    const prepared = await prepareInitialization(
      projectId,
      10,
      [10],
      Keypair.generate().publicKey,
      stranger.publicKey,
    );
    await expectFailure(
      provider.sendAndConfirm(new Transaction().add(prepared.ed25519, prepared.initialize)),
    );
  });

  it("rejects project PDA squatting without the trusted initialization attestation", async () => {
    const projectId = newProjectId();
    const prepared = await prepareInitialization(
      projectId,
      100,
      [100],
      Keypair.generate().publicKey,
      client,
      Keypair.generate(),
    );
    await expectFailure(
      provider.sendAndConfirm(new Transaction().add(prepared.ed25519, prepared.initialize)),
      "InvalidAuthorization",
    );
  });

  it("accepts Client deposits and records the fully funded amount", async () => {
    const projectId = newProjectId();
    const fixture = await initialize(projectId, 1_000_000, [1_000_000]);
    await program.methods.depositEscrow(new anchor.BN(400_000))
      .accounts({ client, config: configPda(), escrow: fixture.escrow, systemProgram: SystemProgram.programId }).rpc();
    await program.methods.depositEscrow(new anchor.BN(600_000))
      .accounts({ client, config: configPda(), escrow: fixture.escrow, systemProgram: SystemProgram.programId }).rpc();
    const account = await accountClients.escrow.fetch(fixture.escrow);
    expect(account.depositedAmount.toNumber()).to.equal(1_000_000);
    expect("funded" in account.status).to.equal(true);
  });

  it("rejects a deposit from a wallet other than the recorded Client", async () => {
    const fixture = await initialize(newProjectId(), 100, [100]);
    const attacker = Keypair.generate();
    await expectFailure(
      program.methods.depositEscrow(new anchor.BN(100))
        .accounts({ client: attacker.publicKey, config: configPda(), escrow: fixture.escrow, systemProgram: SystemProgram.programId })
        .signers([attacker]).rpc(),
      "has one",
    );
  });

  it("rejects a zero-value deposit", async () => {
    const fixture = await initialize(newProjectId(), 100, [100]);
    await expectFailure(
      program.methods.depositEscrow(new anchor.BN(0))
        .accounts({ client, config: configPda(), escrow: fixture.escrow, systemProgram: SystemProgram.programId }).rpc(),
      "ZeroDeposit",
    );
  });

  it("rejects duplicate initialization for one project identifier", async () => {
    const projectId = newProjectId();
    await initialize(projectId, 100, [100]);
    await expectFailure(initialize(projectId, 100, [100]), "already in use");
  });

  it("rejects program-controlled PDAs as a Freelancer beneficiary", async () => {
    const escrowProjectId = newProjectId();
    await expectFailure(
      initialize(escrowProjectId, 100, [100], deriveEscrow(escrowProjectId)),
      "InvalidFreelancer",
    );
    await expectFailure(
      initialize(newProjectId(), 100, [100], configPda()),
      "InvalidFreelancer",
    );
  });

  it("rejects checked allocation overflow", async () => {
    const projectId = newProjectId();
    const maxU64 = new anchor.BN("18446744073709551615");
    await expectFailure(
      initialize(projectId, maxU64, [maxU64, new anchor.BN(1)]),
      "ArithmeticOverflow",
    );
  });

  it("releases exactly one approved allocation to the recorded Freelancer and preserves rent", async () => {
    const fixture = await createFunded([400_000, 600_000]);
    const beforeBalance = await provider.connection.getBalance(fixture.freelancer);
    const release = await releaseInstructions({ releaseFixture: fixture, index: 0, amount: 400_000 });
    await sendRelease(release);
    const account = await accountClients.escrow.fetch(fixture.escrow);
    const escrowBalance = await provider.connection.getBalance(fixture.escrow);
    const afterBalance = await provider.connection.getBalance(fixture.freelancer);
    expect(afterBalance - beforeBalance).to.equal(400_000);
    expect(account.releasedAmount.toNumber()).to.equal(400_000);
    expect("partiallyReleased" in account.status).to.equal(true);
    expect("released" in account.milestones[0].status).to.equal(true);
    expect(escrowBalance).to.be.at.least(account.rentReserve.toNumber());
    expect(account.usedNonces).to.have.length(1);
  });

  it("rejects release by an unauthorized Client", async () => {
    const fixture = await createFunded([100]);
    const attacker = Keypair.generate();
    const release = await releaseInstructions({
      releaseFixture: fixture, index: 0, amount: 100, clientAccount: attacker.publicKey,
    });
    await expectFailure(sendRelease(release, [attacker]));
  });

  it("rejects a substituted Freelancer account", async () => {
    const fixture = await createFunded([100]);
    const release = await releaseInstructions({
      releaseFixture: fixture, index: 0, amount: 100, freelancerAccount: Keypair.generate().publicKey,
    });
    await expectFailure(sendRelease(release));
  });

  it("rejects an out-of-range milestone index", async () => {
    const fixture = await createFunded([100]);
    const release = await releaseInstructions({ releaseFixture: fixture, index: 7, amount: 100 });
    await expectFailure(sendRelease(release), "InvalidMilestoneIndex");
  });

  it("rejects an amount that differs from the predefined milestone allocation", async () => {
    const fixture = await createFunded([100]);
    const release = await releaseInstructions({ releaseFixture: fixture, index: 0, amount: 99 });
    await expectFailure(sendRelease(release), "InvalidReleaseAmount");
  });

  it("rejects expired backend authorizations", async () => {
    const fixture = await createFunded([100]);
    const currentSlot = await provider.connection.getSlot();
    const release = await releaseInstructions({ releaseFixture: fixture, index: 0, amount: 100, expiry: Math.max(0, currentSlot - 1) });
    await expectFailure(sendRelease(release), "AuthorizationExpired");
  });

  it("rejects authorizations that exceed the allowed future slot window", async () => {
    const fixture = await createFunded([100]);
    const currentSlot = await provider.connection.getSlot();
    const release = await releaseInstructions({
      releaseFixture: fixture,
      index: 0,
      amount: 100,
      expiry: currentSlot + 151,
    });
    await expectFailure(sendRelease(release), "AuthorizationExpiryTooFar");
  });

  it("rejects an all-zero nonce", async () => {
    const fixture = await createFunded([100]);
    const release = await releaseInstructions({
      releaseFixture: fixture,
      index: 0,
      amount: 100,
      nonce: new Uint8Array(32),
    });
    await expectFailure(sendRelease(release), "InvalidNonce");
  });

  it("rejects a nonce replayed for another milestone", async () => {
    const fixture = await createFunded([100, 200]);
    const nonce = new Uint8Array(randomBytes(32));
    const first = await releaseInstructions({ releaseFixture: fixture, index: 0, amount: 100, nonce });
    await sendRelease(first);
    const replay = await releaseInstructions({ releaseFixture: fixture, index: 1, amount: 200, nonce });
    await expectFailure(sendRelease(replay), "NonceAlreadyUsed");
  });

  it("rejects duplicate release of a paid milestone", async () => {
    const fixture = await createFunded([100, 200]);
    const first = await releaseInstructions({ releaseFixture: fixture, index: 0, amount: 100 });
    await sendRelease(first);
    const duplicate = await releaseInstructions({
      releaseFixture: fixture, index: 0, amount: 100, nonce: first.nonce,
    });
    await expectFailure(sendRelease(duplicate), "MilestoneAlreadyReleased");
  });

  it("rejects release from an underfunded escrow", async () => {
    const projectId = newProjectId();
    const fixture = await initialize(projectId, 1_000, [1_000]);
    await program.methods.depositEscrow(new anchor.BN(500))
      .accounts({ client, config: configPda(), escrow: fixture.escrow, systemProgram: SystemProgram.programId }).rpc();
    const release = await releaseInstructions({ releaseFixture: fixture, index: 0, amount: 1_000 });
    await expectFailure(sendRelease(release), "EscrowNotFunded");
  });

  it("rejects an invalid backend signature without changing escrow or beneficiary balances", async () => {
    const fixture = await createFunded([100]);
    const beforeEscrow = await provider.connection.getBalance(fixture.escrow);
    const beforeFreelancer = await provider.connection.getBalance(fixture.freelancer);
    const release = await releaseInstructions({
      releaseFixture: fixture, index: 0, amount: 100, invalidSignature: true,
    });
    await expectFailure(sendRelease(release));
    const account = await accountClients.escrow.fetch(fixture.escrow);
    expect(account.releasedAmount.toNumber()).to.equal(0);
    expect("funded" in account.status).to.equal(true);
    expect(await provider.connection.getBalance(fixture.escrow)).to.equal(beforeEscrow);
    expect(await provider.connection.getBalance(fixture.freelancer)).to.equal(beforeFreelancer);
  });

  it("rejects a valid attestation signed by an unconfigured key", async () => {
    const fixture = await createFunded([100]);
    const release = await releaseInstructions({
      releaseFixture: fixture,
      index: 0,
      amount: 100,
      authority: Keypair.generate(),
    });
    await expectFailure(sendRelease(release), "InvalidAuthorization");
  });

  it("rejects an authorization signed with a different nonce", async () => {
    const fixture = await createFunded([100]);
    const release = await releaseInstructions({
      releaseFixture: fixture,
      index: 0,
      amount: 100,
      nonce: new Uint8Array(randomBytes(32)),
      signedNonce: new Uint8Array(randomBytes(32)),
    });
    await expectFailure(sendRelease(release), "InvalidAuthorization");
  });

  it("rejects a canonical signature instruction with trailing malformed data", async () => {
    const fixture = await createFunded([100]);
    const release = await releaseInstructions({ releaseFixture: fixture, index: 0, amount: 100 });
    const malformedEd25519 = new TransactionInstruction({
      programId: release.ed25519.programId,
      keys: release.ed25519.keys,
      data: Buffer.concat([release.ed25519.data, Buffer.from([0])]),
    });
    await expectFailure(sendRelease({ ...release, ed25519: malformedEd25519 }));
  });

  it("rejects a valid attestation placed after the release instruction", async () => {
    const fixture = await createFunded([100]);
    const release = await releaseInstructions({ releaseFixture: fixture, index: 0, amount: 100 });
    const transaction = new Transaction().add(release.release, release.ed25519);
    await expectFailure(provider.sendAndConfirm(transaction));
  });

  it("rejects substituting another escrow for a signed authorization", async () => {
    const signedFixture = await createFunded([100]);
    const targetFixture = await createFunded([100]);
    const release = await releaseInstructions({
      releaseFixture: targetFixture, signedFixture, index: 0, amount: 100,
    });
    await expectFailure(sendRelease(release), "InvalidAuthorization");
  });

  it("derives the same escrow PDA from the stable seed tuple and bump", async () => {
    const projectId = newProjectId();
    const [expectedPda, bump] = PublicKey.findProgramAddressSync(
      [Buffer.from("escrow"), Buffer.from(projectId)], program.programId,
    );
    const withBump = PublicKey.createProgramAddressSync(
      [Buffer.from("escrow"), Buffer.from(projectId), Buffer.from([bump])],
      program.programId,
    );
    expect(deriveEscrow(projectId).equals(expectedPda)).to.equal(true);
    expect(withBump.equals(expectedPda)).to.equal(true);
  });

  it("allows only the upgrade authority to rotate the release signer after the delay", async () => {
    const existingEscrow = await createFunded([100]);
    const nextAuthority = Keypair.generate();
    const attacker = Keypair.generate();
    const attackerAirdrop = await provider.connection.requestAirdrop(
      attacker.publicKey,
      LAMPORTS_PER_SOL,
    );
    await provider.connection.confirmTransaction(attackerAirdrop, "confirmed");

    await expectFailure(
      program.methods.proposeReleaseAuthorityRotation(nextAuthority.publicKey)
        .accounts(governanceAccounts(attacker.publicKey))
        .signers([attacker])
        .rpc(),
      "UnauthorizedConfigInitializer",
    );

    await program.methods.proposeReleaseAuthorityRotation(nextAuthority.publicKey)
      .accounts(governanceAccounts())
      .rpc();
    const configAfterProposal = await accountClients.protocolConfig.fetch(configPda());
    expect(configAfterProposal.pendingReleaseAuthority.equals(nextAuthority.publicKey)).to.equal(true);
    const activationSlot = configAfterProposal.rotationNotBeforeSlot.toNumber();

    await expectFailure(
      program.methods.executeReleaseAuthorityRotation()
        .accounts(governanceAccounts(attacker.publicKey))
        .signers([attacker])
        .rpc(),
      "UnauthorizedConfigInitializer",
    );

    await expectFailure(
      program.methods.executeReleaseAuthorityRotation()
        .accounts(governanceAccounts())
        .rpc(),
      "RotationDelayNotElapsed",
    );

    while ((await provider.connection.getSlot("confirmed")) < activationSlot) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    }
    await program.methods.executeReleaseAuthorityRotation()
      .accounts(governanceAccounts())
      .rpc();

    const configAfterRotation = await accountClients.protocolConfig.fetch(configPda());
    expect(configAfterRotation.trustedReleaseAuthority.equals(nextAuthority.publicKey)).to.equal(true);
    expect(configAfterRotation.pendingReleaseAuthority.equals(PublicKey.default)).to.equal(true);
    releaseAuthority = nextAuthority;

    // Existing escrows use the current global signer, so rotation does not strand their state.
    const release = await releaseInstructions({ releaseFixture: existingEscrow, index: 0, amount: 100 });
    await sendRelease(release);
    const escrow = await accountClients.escrow.fetch(existingEscrow.escrow);
    expect("complete" in escrow.status).to.equal(true);

    await program.methods.proposeReleaseAuthorityRotation(initialReleaseAuthority.publicKey)
      .accounts(governanceAccounts())
      .rpc();
    const configBeforeRestore = await accountClients.protocolConfig.fetch(configPda());
    while ((await provider.connection.getSlot("confirmed")) < configBeforeRestore.rotationNotBeforeSlot.toNumber()) {
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    await program.methods.executeReleaseAuthorityRotation()
      .accounts(governanceAccounts())
      .rpc();
    const restoredConfig = await accountClients.protocolConfig.fetch(configPda());
    expect(restoredConfig.trustedReleaseAuthority.equals(initialReleaseAuthority.publicKey)).to.equal(true);
    expect(restoredConfig.pendingReleaseAuthority.equals(PublicKey.default)).to.equal(true);
    releaseAuthority = initialReleaseAuthority;
  });
});
