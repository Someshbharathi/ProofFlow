import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  assertAllocationMutationAllowed,
  assertEscrowAccountingInvariants,
  assertMilestoneAdditionAllowed,
  assertTransactionAllocationRules,
  assertUniqueEscrowTransactions,
  canReadHistoricalEscrow,
  deriveMilestoneAllocations,
  solToLamports,
} from "./amounts.ts";
import { EscrowIdentityError, validateEscrowIdentity } from "./server/identity-validation.ts";

const baseIdentity = {
  authenticatedUserId: "client-id", expectedActorRole: "client",
  profile: { id: "client-id", role: "client", role_confirmed: true },
  participantProfiles: [
    { id: "client-id", role: "client", role_confirmed: true },
    { id: "freelancer-id", role: "freelancer", role_confirmed: true },
  ],
  project: { id: "project-id", client_id: "client-id", status: "in_progress" },
  activeMemberships: [{ id: "membership-id", project_id: "project-id", client_id: "client-id", freelancer_id: "freelancer-id", status: "active" }],
  wallets: [
    { user_id: "client-id", wallet_address: "clientWalletAddress111111111111111111", network: "devnet", verified_at: "2026-12-01T00:00:00Z" },
    { user_id: "freelancer-id", wallet_address: "freelancerWalletAddress11111111111111", network: "devnet", verified_at: "2026-12-01T00:00:00Z" },
  ],
};

test("verified identity resolves the project client and active freelancer", () => {
  const result = validateEscrowIdentity(baseIdentity);
  assert.equal(result.client.userId, "client-id");
  assert.equal(result.freelancer.userId, "freelancer-id");
  const freelancerResult = validateEscrowIdentity({ ...baseIdentity, authenticatedUserId: "freelancer-id",
    expectedActorRole: "freelancer", profile: { id: "freelancer-id", role: "freelancer", role_confirmed: true } });
  assert.equal(freelancerResult.actorRole, "freelancer");
});

test("escrow identity rejects projects that are not in progress", () => {
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, project: { ...baseIdentity.project, status: "open" } }), EscrowIdentityError);
});

test("confirmed role is required and each project role is checked", () => {
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, profile: { ...baseIdentity.profile, role_confirmed: false } }), EscrowIdentityError);
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, authenticatedUserId: "freelancer-id", expectedActorRole: "freelancer" }), EscrowIdentityError);
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, expectedActorRole: "freelancer" }), EscrowIdentityError);
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity,
    participantProfiles: baseIdentity.participantProfiles.map((profile) => ({ ...profile, role_confirmed: false })) }), EscrowIdentityError);
});

test("missing, ambiguous, inconsistent, or unverified assignment and wallets fail closed", () => {
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, activeMemberships: [] }), EscrowIdentityError);
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, activeMemberships: [...baseIdentity.activeMemberships, ...baseIdentity.activeMemberships] }), EscrowIdentityError);
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, wallets: baseIdentity.wallets.slice(0, 1) }), EscrowIdentityError);
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, wallets: baseIdentity.wallets.map((wallet) => ({ ...wallet, network: "mainnet" })) }), EscrowIdentityError);
  assert.throws(() => validateEscrowIdentity({ ...baseIdentity, wallets: baseIdentity.wallets.map((wallet) => ({ ...wallet, verified_at: null })) }), EscrowIdentityError);
});

test("SOL conversion uses exact decimals and rejects floats, precision, negative values, and u64 overflow", () => {
  assert.equal(solToLamports("1.000000001"), BigInt("1000000001"));
  assert.equal(solToLamports("18446744073.709551615"), BigInt("18446744073709551615"));
  assert.equal(solToLamports("0.000000001"), BigInt(1));
  assert.throws(() => solToLamports("0.0000000001"));
  assert.throws(() => solToLamports("-1"));
  assert.throws(() => solToLamports("18446744073.709551616"));
  assert.throws(() => solToLamports(1));
});

test("milestones cap at 32 and allocation total derives from milestones rather than budget", () => {
  const derived = deriveMilestoneAllocations([
    { id: "b", sequence_number: 2, amount: "0.2" }, { id: "a", sequence_number: 1, amount: "0.1" },
  ]);
  assert.equal(derived.totalAllocatedLamports, BigInt("300000000"));
  assert.equal(derived.milestones[0].onchainIndex, 0);
  assert.throws(() => deriveMilestoneAllocations(Array.from({ length: 33 }, (_, i) => ({ id: String(i), sequence_number: i + 1, amount: "1" }))));
});

test("partial funding can accumulate but cannot release an underfunded milestone", () => {
  assertEscrowAccountingInvariants({ allocated: BigInt(10), deposited: BigInt(4), released: BigInt(0), refunded: BigInt(0),
    milestones: [{ allocated: BigInt(10), funded: BigInt(4), released: BigInt(0), refunded: BigInt(0) }] });
  assert.throws(() => assertEscrowAccountingInvariants({ allocated: BigInt(10), deposited: BigInt(4), released: BigInt(10), refunded: BigInt(0),
    milestones: [{ allocated: BigInt(10), funded: BigInt(4), released: BigInt(10), refunded: BigInt(0) }] }));
});

test("duplicate chain signatures and idempotency keys are rejected", () => {
  assertUniqueEscrowTransactions([{ signature: "sig-1", idempotencyKey: "deposit-1" }]);
  assert.throws(() => assertUniqueEscrowTransactions([
    { signature: "sig-1", idempotencyKey: "deposit-1" }, { signature: "sig-1", idempotencyKey: "deposit-2" },
  ]));
  assert.throws(() => assertUniqueEscrowTransactions([
    { signature: "sig-1", idempotencyKey: "deposit-1" }, { signature: "sig-2", idempotencyKey: "deposit-1" },
  ]));
});

test("transaction allocation totals are capped and type-specific finalization reconciles exactly", () => {
  assert.throws(() => assertTransactionAllocationRules({ kind: "deposit", amountLamports: BigInt(10), milestoneIndex: null,
    finalized: false, allocations: [{ onchainIndex: 0, amountLamports: BigInt(6) }, { onchainIndex: 1, amountLamports: BigInt(5) }] }));
  assert.throws(() => assertTransactionAllocationRules({ kind: "deposit", amountLamports: BigInt(10), milestoneIndex: null,
    finalized: true, allocations: [{ onchainIndex: 0, amountLamports: BigInt(9) }] }));
  assertTransactionAllocationRules({ kind: "deposit", amountLamports: BigInt(10), milestoneIndex: null,
    finalized: true, allocations: [{ onchainIndex: 0, amountLamports: BigInt(6) }, { onchainIndex: 1, amountLamports: BigInt(4) }] });
  assertTransactionAllocationRules({ kind: "initialization", amountLamports: BigInt(0), milestoneIndex: null,
    finalized: true, allocations: [] });
  assertTransactionAllocationRules({ kind: "refund", amountLamports: BigInt(10), milestoneIndex: null,
    finalized: true, allocations: [{ onchainIndex: 0, amountLamports: BigInt(7) }, { onchainIndex: 1, amountLamports: BigInt(3) }] });
  assert.throws(() => assertTransactionAllocationRules({ kind: "release", amountLamports: BigInt(10), milestoneIndex: 0,
    finalized: true, allocations: [{ onchainIndex: 0, amountLamports: BigInt(10), allocatedLamports: BigInt(9) }] }));
});

test("serialized concurrent allocation model admits only one attempt that fits", async () => {
  // This models the SQL row-lock critical section; it is not a PostgreSQL concurrency test.
  let reserved = BigInt(0);
  let tail = Promise.resolve();
  const amountLimit = BigInt(10);
  const attempt = (amount) => {
    const operation = tail.then(() => {
      if (reserved + amount > amountLimit) throw new Error("allocation limit exceeded");
      reserved += amount;
    });
    tail = operation.catch(() => {});
    return operation;
  };
  const results = await Promise.allSettled([attempt(BigInt(6)), attempt(BigInt(6))]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(reserved, BigInt(6));
});

test("finalized allocations are immutable and duplicate transaction retries do not duplicate rows", () => {
  assertAllocationMutationAllowed("submitted");
  assert.throws(() => assertAllocationMutationAllowed("finalized"));
  assert.throws(() => assertAllocationMutationAllowed("failed"));
  assert.throws(() => assertUniqueEscrowTransactions([
    { signature: "same-signature", idempotencyKey: "same-request" },
    { signature: "same-signature", idempotencyKey: "same-request" },
  ]));
});

test("milestone cap rejects additions but does not reject ordinary legacy-row edits", () => {
  assertMilestoneAdditionAllowed(31);
  assert.throws(() => assertMilestoneAdditionAllowed(32));
  assert.throws(() => assertMilestoneAdditionAllowed(36));
});

test("historical escrow access is limited to the recorded participants and assignment", () => {
  const escrow = { clientUserId: "client", freelancerUserId: "former-freelancer", hasMatchingHistoricalAssignment: true };
  assert.equal(canReadHistoricalEscrow({ id: "former-freelancer", role: "freelancer", roleConfirmed: true }, escrow), true);
  assert.equal(canReadHistoricalEscrow({ id: "other-freelancer", role: "freelancer", roleConfirmed: true }, escrow), false);
  assert.equal(canReadHistoricalEscrow({ id: "former-freelancer", role: "freelancer", roleConfirmed: false }, escrow), false);
  assert.equal(canReadHistoricalEscrow({ id: "other", role: "freelancer", roleConfirmed: true },
    { ...escrow, hasMatchingHistoricalAssignment: false }), false);
});

test("migration text has row locks, finalization guards, and least-privilege grants", () => {
  const migration = readFileSync(new URL("../../../supabase/migrations/202612040001_escrow_database_foundation.sql", import.meta.url), "utf8");
  assert.match(migration, /where t\.id = transaction_id_value\s+for update/i);
  assert.match(migration, /perform e\.id from public\.project_escrows e where e\.id = transaction_escrow_id for update/i);
  assert.match(migration, /allocations for finalized or failed transactions are immutable/i);
  assert.match(migration, /finalized escrow transaction allocations must equal the transaction amount/i);
  assert.match(migration, /total_allocated_lamports = pg_catalog\.trunc\(total_allocated_lamports\)/i);
  assert.match(migration, /unique index project_escrow_transactions_one_initialization_idx[\s\S]*where transaction_type = 'initialization'/i);
  assert.match(migration, /revoke all on table[\s\S]*from public, anon, authenticated, service_role/i);
  assert.doesNotMatch(migration, /grant all on table public\.project_escrows/i);
  assert.match(migration, /grant update \(confirmation_status\)/i);
  assert.doesNotMatch(migration, /grant insert \([^)]*confirmation_status/i);
  const privilegeBlock = migration.slice(migration.indexOf("revoke all on table"), migration.indexOf("create policy \"Escrow participants read their escrow\""));
  assert.doesNotMatch(privilegeBlock, /grant (?:insert|update|delete)[\s\S]* to authenticated/i);
  assert.match(migration, /m\.freelancer_id = \(select auth\.uid\(\)\)[\s\S]*\)\s*\)\s*\)\s*;/i);
  assert.match(migration, /new\.project_id is not distinct from old\.project_id then\s+return new/i);
});

test("migration orders all milestone parent locks before count, validation, and escrow guards", () => {
  const migration = readFileSync(new URL("../../../supabase/migrations/202612040001_escrow_database_foundation.sql", import.meta.url), "utf8");
  const projectsMigration = readFileSync(new URL("../../../supabase/migrations/202611080001_projects_and_milestones.sql", import.meta.url), "utf8");
  const limitStart = migration.indexOf("create function public.enforce_new_project_milestone_limit()");
  const limitEnd = migration.indexOf("\n$$;", limitStart);
  const guardStart = migration.indexOf("create function public.guard_escrowed_project_milestone()");
  const guardEnd = migration.indexOf("\n$$;", guardStart);
  assert.ok(limitStart >= 0 && limitEnd > limitStart);
  assert.ok(guardStart >= 0 && guardEnd > guardStart);
  const limitFunction = migration.slice(limitStart, limitEnd);
  const guardFunction = migration.slice(guardStart, guardEnd);
  for (const body of [limitFunction, guardFunction]) {
    assert.match(body, /for project_to_lock in[\s\S]*order by requested\.project_id[\s\S]*perform 1 from public\.projects p where p\.id = project_to_lock for update/i);
  }
  assert.match(limitFunction, /order by requested\.project_id[\s\S]*perform 1[\s\S]*select count\(\*\) into existing_count/i);
  assert.match(projectsMigration, /create or replace function public\.validate_project_milestone\([\s\S]*?from public\.projects project[\s\S]*?for update/i);
  assert.match(migration, /create trigger project_milestones_enforce_32[\s\S]*?create trigger project_milestones_guard_escrow/i);
});

test("escrow lifecycle is derived atomically from finalized counters and pending or failed transaction state", () => {
  const migration = readFileSync(new URL("../../../supabase/migrations/202612040001_escrow_database_foundation.sql", import.meta.url), "utf8");
  const start = migration.indexOf("create function public.apply_finalized_project_escrow_transaction()");
  const end = migration.indexOf("\n$$;", start);
  assert.ok(start >= 0 && end > start);
  const lifecycleFunction = migration.slice(start, end);
  assert.match(migration, /after insert or update of confirmation_status on public\.project_escrow_transactions/i);
  assert.match(lifecycleFunction, /apply_finalized_accounting := old\.confirmation_status <> 'finalized'[\s\S]*new\.confirmation_status = 'finalized'/i);
  assert.match(lifecycleFunction, /initialization_failed[\s\S]*refund_is_pending/i);
  for (const status of ["pending_initialization", "initialized", "partially_funded", "funded", "partially_released", "completed", "refund_pending", "refunded", "failed"]) {
    assert.match(lifecycleFunction, new RegExp(`'${status}'`, "i"));
  }
  assert.match(migration, /escrow initialization must be finalized before deposits, releases, or refunds/i);
  assert.match(migration, /where transaction_type = 'initialization' and confirmation_status <> 'failed'/i);
  assert.match(lifecycleFunction, /update public\.project_escrows[\s\S]*set lifecycle_status = derived_lifecycle_status/i);
  assert.doesNotMatch(migration, /grant update \(lifecycle_status\) on table public\.project_escrows/i);
});

/*
 * PostgreSQL concurrency plan (not executed by this JavaScript test):
 * In a disposable database, select two projects A/B without escrows and two
 * milestones whose moves won't violate per-project sequence uniqueness or the
 * 32-row cap. Session 1 begins and reparents milestone A -> B, then pauses
 * before COMMIT. Session 2 begins and reparents milestone B -> A. Observe that
 * session 2 waits on the lower UUID parent lock rather than holding the other
 * parent and forming a cycle. Commit session 1, allow session 2 to finish, then
 * verify both updates commit, both project counts remain <= 32, and no
 * deadlock error occurs. Repeat with opposite UUID ordering. This requires two
 * independent PostgreSQL connections and is not replaced by the static test.
 */
