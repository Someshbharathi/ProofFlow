import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@solana/web3.js";
import { decodeAgreement, discriminator, instructions, operations, settlementCommitment } from "./lifecycle.ts";

const key = () => Keypair.generate().publicKey;

test("settlement terms bind escrow, allocation, both recorded destinations, and exact shares", () => {
  const project = new Uint8Array(32).fill(4), client = key(), freelancer = key();
  const digest = settlementCommitment(project, client, freelancer, 2, 35n, 65n);
  assert.equal(digest.length, 32);
  assert.notDeepEqual(digest, settlementCommitment(project, client, freelancer, 2, 36n, 64n));
  assert.notDeepEqual(digest, settlementCommitment(project, freelancer, client, 2, 35n, 65n));
  assert.notDeepEqual(digest, settlementCommitment(project, client, freelancer, 3, 35n, 65n));
});

test("settlement command binds both exact shares and uses the stable operation indexes", () => {
  assert.equal(operations.indexOf("offerSettlement"), 16);
  assert.equal(operations.indexOf("confirmSettlement"), 17);
  const project = new Uint8Array(32).fill(5), client = key(), freelancer = key();
  const [ix] = instructions({ project, actor:client, client, freelancer, epoch:1n, validUntil:20n,
    action:"confirmSettlement", revision:9n, index:1, amount:0n, commitment:new Uint8Array(32),
    settlementClientAmount:25n, settlementFreelancerAmount:75n });
  assert.equal(ix.data.length, 90);
  assert.equal(ix.data[24], 17);
  assert.equal(ix.data.readBigUInt64LE(34), 25n);
  assert.equal(ix.data.readBigUInt64LE(42), 75n);
});

function settledAccount(clientShare, deposited = 10n) {
  const project = Buffer.alloc(32, 1), client = Buffer.from(key().toBytes()), freelancer = Buffer.from(key().toBytes());
  const item = Buffer.alloc(125);
  item.writeBigUInt64LE(deposited, 0);
  item.writeBigUInt64LE(deposited, 8);
  item[16] = 9;
  item.writeBigUInt64LE(clientShare, 17);
  item.set(Buffer.alloc(32, 8), 25);
  item.set(Buffer.alloc(32, 7), 57);
  item[92] = 0x40;
  item.set(Buffer.alloc(32, 6), 93);
  const data = Buffer.alloc(8 + 32 + 32 + 32 + 8 + 8 + 8 + 1 + 1 + 32 + 4 + item.length);
  discriminator("account:Agreement").copy(data, 0);
  project.copy(data, 8); client.copy(data, 40); freelancer.copy(data, 72);
  data.writeBigUInt64LE(100n, 104); data.writeBigUInt64LE(5n, 112); data.writeBigUInt64LE(3n, 120);
  data[128] = 1; data[129] = 1; data.writeUInt32LE(1, 162); item.copy(data, 166);
  return data;
}

test("settled allocation preserves principal conservation and admits closure", () => {
  const state = decodeAgreement(settledAccount(3n));
  assert.equal(state.items[0].phase, "settled");
  assert.equal(state.items[0].settlementClientAmount, 3n);
  assert.equal(state.items[0].settlementFreelancerAmount, 7n);
  assert.equal(state.outstanding, 0n);
  assert.equal(state.closed, true);
});

test("decoder rejects settlement shares above unresolved principal", () => {
  assert.throws(() => decodeAgreement(settledAccount(11n)), /Invalid settlement allocation/);
});

test("decoder rejects a settled phase without the settlement terminal flag", () => {
  const data = settledAccount(3n);
  data[166 + 92] = 0;
  assert.throws(() => decodeAgreement(data), /Invalid lifecycle allocation/);
});
