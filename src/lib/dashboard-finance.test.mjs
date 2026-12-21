import test from "node:test";
import assert from "node:assert/strict";
import { formatLamports, summarizeFinalizedReceipts, summarizeLegacyFinalizedTransactions } from "./dashboard-finance-core.ts";

function receipt(revision, operation, changes = {}) {
  return {
    project_id: "project-a", client_id: "client-a", freelancer_id: "freelancer-a",
    revision, signature: `signature-${revision}`, finalized_slot: revision * 10,
    indexed_at: "2026-12-21T10:00:00Z", operation, total: "100000000",
    deposited: "0", released: "0", refunded: "0", settled_client: "0",
    settled_freelancer: "0", rent_returned: "0", project: { title: "Project A" },
    ...changes,
  };
}

test("formats lamports exactly without floating point rounding", () => {
  assert.equal(formatLamports(1_000_000_001n), "1.000000001");
  assert.equal(formatLamports(50_000_000n), "0.05");
  assert.equal(formatLamports(0n), "0");
});

test("summarizes only the latest finalized row and derives participant events", () => {
  const rows = [
    receipt(4, "confirm", { deposited: "100000000", released: "40000000", refunded: "10000000" }),
    receipt(3, "release", { deposited: "100000000", released: "40000000" }),
    receipt(2, "deposit", { deposited: "100000000" }),
    receipt(1, "open"),
  ];
  const client = summarizeFinalizedReceipts(rows, "client");
  assert.equal(client.receiptCount, 1);
  assert.equal(client.deposited, 100_000_000n);
  assert.equal(client.released, 40_000_000n);
  assert.equal(client.paidToFreelancers, 40_000_000n);
  assert.equal(client.held, 50_000_000n);
  assert.equal(client.received, 10_000_000n);
  assert.deepEqual(client.events.map(event => event.title), ["Client refund", "Milestone payment", "Escrow deposit"]);
  assert.deepEqual(client.events.map(event => event.amount), ["+0.01 SOL", "−0.04 SOL", "−0.1 SOL"]);

  const freelancer = summarizeFinalizedReceipts(rows, "freelancer");
  assert.equal(freelancer.received, 40_000_000n);
  assert.deepEqual(freelancer.events.map(event => event.title), ["Milestone payment"]);
  assert.equal(freelancer.events[0].amount, "+0.04 SOL");
});

test("includes only each participant's share from bilateral settlement", () => {
  const row = receipt(8, "confirmSettlement", {
    deposited: "90000000", released: "30000000", settled_client: "20000000", settled_freelancer: "40000000",
  });
  const client = summarizeFinalizedReceipts([row], "client");
  const freelancer = summarizeFinalizedReceipts([row], "freelancer");
  assert.equal(client.held, 0n);
  assert.equal(client.received, 20_000_000n);
  assert.equal(freelancer.received, 70_000_000n);
  assert.equal(client.paidToFreelancers, 70_000_000n);
  assert.equal(client.events[0].amount, "+0.02 SOL");
  assert.equal(freelancer.events[0].amount, "+0.04 SOL");
});

test("fails closed when receipt accounting is malformed or negative", () => {
  assert.throws(() => summarizeFinalizedReceipts([receipt(1, "deposit", { deposited: "not-a-number" })], "client"));
  assert.throws(() => summarizeFinalizedReceipts([receipt(1, "release", { deposited: "10", released: "11" })], "client"));
  assert.throws(() => formatLamports(-1n));
});

test("summarizes only finalized legacy rows for the recorded participant", () => {
  const rows = [
    { project_id: "legacy-a", transaction_signature: "init", transaction_type: "initialization", amount_lamports: "0", finalized_at: "2026-12-20T09:00:00Z" },
    { project_id: "legacy-a", transaction_signature: "deposit", transaction_type: "deposit", amount_lamports: "50000000", finalized_at: "2026-12-20T09:01:00Z" },
    { project_id: "legacy-a", transaction_signature: "release", transaction_type: "release", amount_lamports: "20000000", finalized_at: "2026-12-20T09:02:00Z" },
  ];
  const client = summarizeLegacyFinalizedTransactions(rows, "client");
  const freelancer = summarizeLegacyFinalizedTransactions(rows, "freelancer");
  assert.equal(client.held, 30_000_000n);
  assert.equal(client.received, 0n);
  assert.deepEqual(client.events.map(event => event.title), ["Milestone payment", "Escrow deposit"]);
  assert.deepEqual(freelancer.events.map(event => event.title), ["Milestone payment"]);
  assert.equal(freelancer.received, 20_000_000n);
});
