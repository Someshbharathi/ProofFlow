import assert from "node:assert/strict";
import test from "node:test";
import nacl from "tweetnacl";
import { Keypair } from "@solana/web3.js";
import { deriveProjectEscrowAddress } from "./chain.ts";
import { buildEd25519AttestationInstruction, buildInitializationAuthorizationMessage, buildReleaseAuthorizationMessage, loadLocalEscrowAttestor, projectUuidDigest, signLocalAttestation } from "./attestation.ts";

const projectId = "89ab0123-4567-489a-8bcd-ef0123456789";

test("local attestor rejects unsafe endpoints before decoding a signer", () => {
  const names = ["NODE_ENV", "NEXT_PUBLIC_SUPABASE_URL", "PROOFFLOW_ESCROW_RPC_URL", "PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64"];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    process.env.NODE_ENV = "test";
    process.env.PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64 = "AA=="; // Deliberately invalid fixture, never a signing key.
    for (const endpoint of ["https://127.0.0.1:8999", "http://127.0.0.1:8999/?x=1", "http://127.0.0.1:8999/rpc"]) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:56421";
      process.env.PROOFFLOW_ESCROW_RPC_URL = endpoint;
      assert.throws(() => loadLocalEscrowAttestor(), /requires loopback/);
    }
    process.env.PROOFFLOW_ESCROW_RPC_URL = "http://127.0.0.1:8999";
    assert.throws(() => loadLocalEscrowAttestor(), /exactly 64 bytes/);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test("project UUID maps deterministically to a 32-byte raw UUID digest", () => {
  const first = projectUuidDigest(projectId);
  assert.equal(first.length, 32);
  assert.deepEqual(first, projectUuidDigest(projectId.toUpperCase()));
  assert.throws(() => projectUuidDigest("not-a-project-id"), /UUID/);
});

test("initialization attestation is bound to the escrow, parties, allocations, nonce, and expiry", () => {
  const client = Keypair.generate().publicKey;
  const freelancer = Keypair.generate().publicKey;
  const authority = Keypair.generate();
  const digest = projectUuidDigest(projectId);
  const [escrow] = deriveProjectEscrowAddress(digest);
  const nonce = new Uint8Array(32).fill(7);
  const input = { escrow, projectId: digest, client, freelancer, releaseAuthority: authority.publicKey, milestoneAmounts: [10n, 20n], nonce, expiresAtSlot: 99n };
  const message = buildInitializationAuthorizationMessage(input);
  const signature = signLocalAttestation(message, authority);
  assert.equal(nacl.sign.detached.verify(message, signature, authority.publicKey.toBytes()), true);
  const instruction = buildEd25519AttestationInstruction(authority.publicKey, message, signature);
  assert.equal(instruction.keys.length, 0);
  assert.equal(instruction.programId.toBase58(), "Ed25519SigVerify111111111111111111111111111");
  const altered = buildInitializationAuthorizationMessage({ ...input, milestoneAmounts: [11n, 19n] });
  assert.equal(nacl.sign.detached.verify(altered, signature, authority.publicKey.toBytes()), false);
  assert.throws(() => buildInitializationAuthorizationMessage({ ...input, escrow: Keypair.generate().publicKey }), /PDA/);
});

test("release authorization binds the exact milestone and rejects invalid fields", () => {
  const client = Keypair.generate().publicKey;
  const freelancer = Keypair.generate().publicKey;
  const authority = Keypair.generate();
  const digest = projectUuidDigest(projectId);
  const [escrow] = deriveProjectEscrowAddress(digest);
  const nonce = new Uint8Array(32).fill(9);
  const input = { escrow, projectId: digest, milestoneIndex: 1, amountLamports: 900n, client, freelancer, releaseAuthority: authority.publicKey, nonce, expiresAtSlot: 120n };
  const message = buildReleaseAuthorizationMessage(input);
  const signature = signLocalAttestation(message, authority);
  assert.equal(nacl.sign.detached.verify(message, signature, authority.publicKey.toBytes()), true);
  assert.notDeepEqual(message, buildReleaseAuthorizationMessage({ ...input, milestoneIndex: 0 }));
  assert.throws(() => buildReleaseAuthorizationMessage({ ...input, milestoneIndex: 32 }), /invalid/);
});
