import assert from "node:assert/strict";
import test from "node:test";
import { Keypair, SystemProgram } from "@solana/web3.js";
import {
  buildDepositEscrowInstruction,
  buildInitializeEscrowInstruction,
  buildReleaseMilestoneInstruction,
  classifySignatureStatus,
  decodeEscrowConfigAccount,
  decodeEscrowAccount,
  deriveProjectEscrowAddress,
  readSignatureStatus,
  reconcileEscrowSnapshot,
} from "./chain.ts";

const u64 = (value) => {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
};

function escrowFixture() {
  const project = Buffer.alloc(32, 7);
  const client = Keypair.generate().publicKey.toBuffer();
  const freelancer = Keypair.generate().publicKey.toBuffer();
  return Buffer.concat([
    Buffer.from([31, 213, 123, 187, 186, 22, 218, 155]), project, client, freelancer,
    u64(900), u64(400), u64(0), Buffer.from([2]), Buffer.from([2, 0, 0, 0]),
    u64(400), Buffer.from([0]), u64(500), Buffer.from([1]),
    Buffer.from([0, 0, 0, 0]), Buffer.from([2]), u64(1), u64(99), Buffer.from([254]),
  ]);
}

test("decodes the pinned Anchor escrow account layout", () => {
  const escrow = decodeEscrowAccount(escrowFixture());
  assert.equal(escrow.totalAmount, 900n);
  assert.equal(escrow.depositedAmount, 400n);
  assert.equal(escrow.milestoneCount, 2);
  assert.deepEqual(escrow.milestones.map((item) => item.status), ["pending", "released"]);
  assert.equal(escrow.status, "funded");
  assert.equal(escrow.createdAt, 1n);
  assert.equal(escrow.rentReserve, 99n);
});

test("account decoding fails closed on a wrong discriminator, truncation, and inconsistent amounts", () => {
  assert.throws(() => decodeEscrowAccount(Buffer.alloc(64)), /discriminator/);
  assert.throws(() => decodeEscrowAccount(escrowFixture().subarray(0, 80)), /truncated/);
  const bad = escrowFixture();
  bad.writeBigUInt64LE(901n, 8 + 32 + 32 + 32);
  assert.throws(() => decodeEscrowAccount(bad), /allocation total/);
});

test("accepts zero-filled Anchor account capacity and rejects nonzero trailing bytes", () => {
  const padded = Buffer.concat([escrowFixture(), Buffer.alloc(128)]);
  assert.equal(decodeEscrowAccount(padded).milestoneCount, 2);
  padded[padded.length - 1] = 1;
  assert.throws(() => decodeEscrowAccount(padded), /nonzero trailing bytes/);
});

test("derives deterministic escrow PDAs and builds an unsigned initialize instruction", () => {
  const client = Keypair.generate().publicKey;
  const freelancer = Keypair.generate().publicKey;
  const projectId = new Uint8Array(32).fill(3);
  const nonce = new Uint8Array(32).fill(4);
  const first = deriveProjectEscrowAddress(projectId)[0];
  assert.equal(first.toBase58(), deriveProjectEscrowAddress(projectId)[0].toBase58());
  const instruction = buildInitializeEscrowInstruction({ client, freelancer, projectId, milestoneAmounts: [100n, 250n], nonce, expiresAtSlot: 1000n });
  assert.equal(instruction.keys[0].pubkey.toBase58(), client.toBase58());
  assert.equal(instruction.keys[0].isSigner, true);
  assert.equal(instruction.keys[2].pubkey.toBase58(), first.toBase58());
  assert.equal(instruction.data.length, 8 + 32 + 32 + 8 + 4 + 16 + 32 + 8);
  assert.equal(instruction.data.readBigUInt64LE(8 + 32 + 32), 350n);
  assert.equal(instruction.keys.some((key) => key.pubkey.equals(SystemProgram.programId)), true);
});

test("builds an unsigned deposit instruction and rejects invalid amounts", () => {
  const client = Keypair.generate().publicKey;
  const escrow = Keypair.generate().publicKey;
  const instruction = buildDepositEscrowInstruction({ client, escrow, amountLamports: 5n });
  assert.equal(instruction.data.length, 16);
  assert.equal(instruction.data.readBigUInt64LE(8), 5n);
  assert.throws(() => buildDepositEscrowInstruction({ client, escrow, amountLamports: 0n }), /positive u64/);
});

test("builds an unsigned milestone release with client consent and attestor replay fields", () => {
  const client = Keypair.generate().publicKey;
  const freelancer = Keypair.generate().publicKey;
  const escrow = Keypair.generate().publicKey;
  const nonce = new Uint8Array(32).fill(9);
  const instruction = buildReleaseMilestoneInstruction({ client, freelancer, escrow, milestoneIndex: 2, amountLamports: 75n, nonce, expiresAtSlot: 900n });
  assert.deepEqual([...instruction.data.subarray(0, 8)], [56, 2, 199, 164, 184, 108, 167, 222]);
  assert.equal(instruction.data[8], 2);
  assert.equal(instruction.data.readBigUInt64LE(9), 75n);
  assert.deepEqual(instruction.data.subarray(17, 49), Buffer.from(nonce));
  assert.equal(instruction.data.readBigUInt64LE(49), 900n);
  assert.equal(instruction.keys[0].pubkey.toBase58(), client.toBase58());
  assert.equal(instruction.keys[0].isSigner, true);
  assert.equal(instruction.keys[3].pubkey.toBase58(), freelancer.toBase58());
  assert.throws(() => buildReleaseMilestoneInstruction({ client, freelancer, escrow, milestoneIndex: 32, amountLamports: 75n, nonce, expiresAtSlot: 900n }), /index/);
  assert.throws(() => buildReleaseMilestoneInstruction({ client, freelancer, escrow, milestoneIndex: 0, amountLamports: 75n, nonce: new Uint8Array(32), expiresAtSlot: 900n }), /nonce/);
});

test("decodes the pinned protocol config authority fields", () => {
  const authority = Keypair.generate().publicKey;
  const pending = Keypair.generate().publicKey;
  const initializedBy = Keypair.generate().publicKey;
  const data = Buffer.concat([
    Buffer.from([207, 91, 250, 28, 152, 179, 215, 209]), authority.toBuffer(), pending.toBuffer(),
    u64(123), initializedBy.toBuffer(), u64(456), Buffer.from([254]),
  ]);
  const config = decodeEscrowConfigAccount(data);
  assert.equal(config.trustedReleaseAuthority.toBase58(), authority.toBase58());
  assert.equal(config.pendingReleaseAuthority.toBase58(), pending.toBase58());
  assert.equal(config.rotationNotBeforeSlot, 123n);
  assert.equal(config.initializedBy.toBase58(), initializedBy.toBase58());
  assert.throws(() => decodeEscrowConfigAccount(Buffer.alloc(data.length)), /config/);
});

test("execution errors cannot unlock resubmission before finality", () => {
  for (const confirmationStatus of [undefined, "processed", "confirmed"]) {
    assert.equal(classifySignatureStatus({ confirmationStatus, err: { InstructionError: 1 } }), "pending");
  }
});

test("classifies chain observations conservatively", () => {
  assert.equal(classifySignatureStatus(null), "not_found");
  assert.equal(classifySignatureStatus({ confirmationStatus: "processed" }), "pending");
  assert.equal(classifySignatureStatus({ confirmationStatus: "confirmed" }), "confirmed");
  assert.equal(classifySignatureStatus({ confirmationStatus: "finalized" }), "finalized");
  assert.equal(classifySignatureStatus({ confirmationStatus: "finalized", err: { InstructionError: 1 } }), "failed");
});

test("reads and classifies mocked RPC signature responses without submitting", async () => {
  const requests = [];
  const connection = { getSignatureStatuses: async (...args) => {
    requests.push(args);
    return { context: { slot: 42 }, value: [{ confirmationStatus: "finalized", err: null }] };
  } };
  assert.equal(await readSignatureStatus(connection, "mock-signature"), "finalized");
  assert.deepEqual(requests, [[ ["mock-signature"], { searchTransactionHistory: true } ]]);
});

test("reconciles a decoded on-chain account against a mocked indexed snapshot", () => {
  const chain = decodeEscrowAccount(escrowFixture());
  const indexed = {
    clientWallet: chain.client.toBase58(), freelancerWallet: chain.freelancer.toBase58(),
    totalAllocatedLamports: 900n, totalDepositedLamports: 400n, totalReleasedLamports: 0n,
    milestoneAllocations: [400n, 500n],
  };
  assert.deepEqual(reconcileEscrowSnapshot(chain, indexed), []);
  assert.deepEqual(reconcileEscrowSnapshot(chain, { ...indexed, totalDepositedLamports: 399n }), ["total_deposited_lamports"]);
});
