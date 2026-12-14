import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@solana/web3.js";
import { buildDepositEscrowInstruction, buildInitializeEscrowInstruction, buildReleaseMilestoneInstruction, deriveProjectEscrowAddress } from "./chain.ts";
import { decodeBase58, parseEscrowInstruction } from "./transaction-verification.ts";

test("strict Base58 decoding retains leading zero bytes and rejects invalid characters", () => {
  assert.deepEqual([...decodeBase58("111")], [0, 0, 0]);
  assert.throws(() => decodeBase58("0OIl"), /Base58/);
  assert.throws(() => decodeBase58(""), /Base58/);
});

test("decodes initialization fields exactly from the pinned Anchor instruction", () => {
  const projectId = new Uint8Array(32).fill(4);
  const nonce = new Uint8Array(32).fill(5);
  const client = Keypair.generate().publicKey;
  const freelancer = Keypair.generate().publicKey;
  const escrow = deriveProjectEscrowAddress(projectId)[0];
  const ix = buildInitializeEscrowInstruction({ client, freelancer, projectId, milestoneAmounts: [123n, 456n], nonce, expiresAtSlot: 900n });
  const result = parseEscrowInstruction(ix.data);
  assert.equal(result.kind, "initialization");
  assert.deepEqual([...result.projectId], [...projectId]);
  assert.deepEqual(result.milestoneAmounts, [123n, 456n]);
  assert.equal(result.totalLamports, 579n);
  assert.equal(result.expiresAtSlot, 900n);
  assert.equal(escrow.equals(ix.keys[2].pubkey), true);
});

test("decodes funding and release fields and rejects mutated instruction data", () => {
  const client = Keypair.generate().publicKey;
  const freelancer = Keypair.generate().publicKey;
  const escrow = Keypair.generate().publicKey;
  const nonce = new Uint8Array(32).fill(7);
  const deposit = parseEscrowInstruction(buildDepositEscrowInstruction({ client, escrow, amountLamports: 500n }).data);
  assert.deepEqual(deposit, { kind: "deposit", amountLamports: 500n });
  const releaseIx = buildReleaseMilestoneInstruction({ client, freelancer, escrow, milestoneIndex: 3, amountLamports: 499n, nonce, expiresAtSlot: 1000n });
  const release = parseEscrowInstruction(releaseIx.data);
  assert.equal(release.kind, "release");
  assert.equal(release.milestoneIndex, 3);
  assert.equal(release.amountLamports, 499n);
  assert.equal(release.expiresAtSlot, 1000n);
  const corrupted = Uint8Array.from(releaseIx.data);
  corrupted[8] = 32;
  assert.throws(() => parseEscrowInstruction(corrupted), /Release/);
});

test("rejects initialization allocations that do not match the encoded total", () => {
  const projectId = new Uint8Array(32).fill(2);
  const client = Keypair.generate().publicKey;
  const freelancer = Keypair.generate().publicKey;
  const nonce = new Uint8Array(32).fill(3);
  const ix = buildInitializeEscrowInstruction({ client, freelancer, projectId, milestoneAmounts: [100n, 200n], nonce, expiresAtSlot: 1000n });
  const corrupted = Uint8Array.from(ix.data);
  corrupted[72] = 45;
  assert.throws(() => parseEscrowInstruction(corrupted), /Initialize/);
});
