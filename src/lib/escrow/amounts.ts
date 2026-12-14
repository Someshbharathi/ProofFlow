export const LAMPORTS_PER_SOL = BigInt("1000000000");
export const SOLANA_U64_MAX = BigInt("18446744073709551615");
export const MAX_ESCROW_MILESTONES = 32;

export type SolAmount = string;

/** Convert a decimal SOL string exactly; JS numbers and exponent notation are rejected. */
export function solToLamports(value: SolAmount): bigint {
  if (typeof value !== "string" || !/^(0|[1-9]\d*)(?:\.(\d{1,9}))?$/.test(value)) {
    throw new Error("Enter a non-negative SOL amount with at most 9 decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  const lamports = BigInt(whole) * LAMPORTS_PER_SOL + BigInt((fraction + "000000000").slice(0, 9));
  if (lamports <= BigInt(0)) throw new Error("SOL amount must be greater than zero.");
  if (lamports > SOLANA_U64_MAX) throw new Error("SOL amount exceeds the Solana u64 limit.");
  return lamports;
}

export type MilestoneAllocationInput = { id: string; sequence_number: number; amount: SolAmount };
export type LamportAllocation = { id: string; onchainIndex: number; allocatedLamports: bigint };

/** Sorts by the persisted sequence and validates allocation totals independently of project budget. */
export function deriveMilestoneAllocations(milestones: MilestoneAllocationInput[]): {
  milestones: LamportAllocation[];
  totalAllocatedLamports: bigint;
} {
  if (!Array.isArray(milestones) || milestones.length < 1 || milestones.length > MAX_ESCROW_MILESTONES) {
    throw new Error("An escrow must contain between 1 and 32 milestones.");
  }
  const ordered = [...milestones].sort((a, b) => a.sequence_number - b.sequence_number);
  const ids = new Set<string>();
  let totalAllocatedLamports = BigInt(0);
  const result = ordered.map((milestone, index) => {
    if (!milestone.id || ids.has(milestone.id) || !Number.isInteger(milestone.sequence_number) || milestone.sequence_number < 1 ||
      (index > 0 && ordered[index - 1].sequence_number === milestone.sequence_number)) {
      throw new Error("Milestone identities and sequence numbers must be unique and valid.");
    }
    ids.add(milestone.id);
    const allocatedLamports = solToLamports(milestone.amount);
    totalAllocatedLamports += allocatedLamports;
    if (totalAllocatedLamports > SOLANA_U64_MAX) throw new Error("Total milestone allocation exceeds the Solana u64 limit.");
    return { id: milestone.id, onchainIndex: index, allocatedLamports };
  });
  return { milestones: result, totalAllocatedLamports };
}

export type MilestoneAccounting = {
  allocated: bigint;
  funded: bigint;
  released: bigint;
  refunded: bigint;
};

export type EscrowAccounting = {
  allocated: bigint;
  deposited: bigint;
  released: bigint;
  refunded: bigint;
  milestones: MilestoneAccounting[];
};

/** Validate accounting snapshots; finalized on-chain state remains authoritative. */
export function assertEscrowAccountingInvariants(value: EscrowAccounting): void {
  for (const [name, amount] of Object.entries({
    allocated: value.allocated, deposited: value.deposited, released: value.released, refunded: value.refunded,
  })) {
    if (typeof amount !== "bigint" || amount < BigInt(0) || amount > SOLANA_U64_MAX) throw new Error(`Invalid ${name} lamport total.`);
  }
  if (value.allocated <= BigInt(0) || value.released + value.refunded > value.deposited || value.deposited > value.allocated) {
    throw new Error("Escrow totals violate funding or settlement bounds.");
  }
  let allocationSum = BigInt(0);
  let fundedSum = BigInt(0);
  let releasedSum = BigInt(0);
  let refundedSum = BigInt(0);
  for (const milestone of value.milestones) {
    if (milestone.allocated <= BigInt(0) || milestone.funded < BigInt(0) || milestone.funded > milestone.allocated ||
      milestone.released < BigInt(0) || milestone.refunded < BigInt(0) || milestone.released + milestone.refunded > milestone.funded ||
      (milestone.released !== BigInt(0) && milestone.released !== milestone.allocated) ||
      (milestone.released > BigInt(0) && milestone.funded !== milestone.allocated)) {
      throw new Error("Milestone funding or settlement exceeds its allocation.");
    }
    allocationSum += milestone.allocated;
    fundedSum += milestone.funded;
    releasedSum += milestone.released;
    refundedSum += milestone.refunded;
  }
  if (allocationSum !== value.allocated || fundedSum !== value.deposited || releasedSum !== value.released || refundedSum !== value.refunded) {
    throw new Error("Escrow totals do not reconcile with milestone accounting.");
  }
}

export type EscrowTxIdentity = { signature: string; idempotencyKey: string };

export type EscrowTransactionKind = "initialization" | "deposit" | "release" | "refund";
export type EscrowTransactionAllocation = {
  onchainIndex: number;
  amountLamports: bigint;
  allocatedLamports?: bigint;
};

/** Pure mirror of the DB trigger's transaction-kind and finalization rules. */
export function assertTransactionAllocationRules(input: {
  kind: EscrowTransactionKind;
  amountLamports: bigint;
  milestoneIndex: number | null;
  finalized: boolean;
  allocations: EscrowTransactionAllocation[];
}): void {
  if (input.amountLamports < BigInt(0) || input.amountLamports > SOLANA_U64_MAX) {
    throw new Error("Transaction amount must be an unsigned 64-bit integer.");
  }
  for (const allocation of input.allocations) {
    if (!Number.isInteger(allocation.onchainIndex) || allocation.onchainIndex < 0 || allocation.onchainIndex >= MAX_ESCROW_MILESTONES ||
        typeof allocation.amountLamports !== "bigint" || allocation.amountLamports <= BigInt(0) || allocation.amountLamports > SOLANA_U64_MAX) {
      throw new Error("Transaction milestone allocations must be positive u64 integers with valid indexes.");
    }
  }
  if (input.kind === "initialization") {
    if (input.amountLamports !== BigInt(0) || input.milestoneIndex !== null || input.allocations.length !== 0) {
      throw new Error("Initialization transactions have zero amount and no milestone allocation lines.");
    }
    return;
  }
  if (input.kind === "release") {
    if (!Number.isInteger(input.milestoneIndex) || input.milestoneIndex! < 0 || input.milestoneIndex! >= MAX_ESCROW_MILESTONES ||
        input.allocations.length !== 1 || input.allocations[0].onchainIndex !== input.milestoneIndex ||
        input.allocations[0].amountLamports !== input.amountLamports ||
        (input.allocations[0].allocatedLamports !== undefined && input.allocations[0].amountLamports !== input.allocations[0].allocatedLamports)) {
      throw new Error("A release must settle one full milestone at its on-chain index.");
    }
  } else if (input.milestoneIndex !== null) {
    throw new Error("Deposits and refunds may be attributed across milestone allocation lines.");
  }
  const total = input.allocations.reduce((sum, allocation) => sum + allocation.amountLamports, BigInt(0));
  if (total > input.amountLamports) throw new Error("Milestone allocations exceed the parent transaction amount.");
  if (input.finalized && (input.allocations.length === 0 || total !== input.amountLamports)) {
    throw new Error("A finalized deposit, release, or refund must reconcile exactly to its transaction amount.");
  }
}

export function assertAllocationMutationAllowed(status: "submitted" | "confirmed" | "finalized" | "failed"): void {
  if (status === "finalized" || status === "failed") throw new Error("Finalized or failed transaction allocations are immutable.");
}

/** This applies only to add operations; existing over-limit projects can still be edited. */
export function assertMilestoneAdditionAllowed(existingCount: number): void {
  if (!Number.isInteger(existingCount) || existingCount < 0 || existingCount >= MAX_ESCROW_MILESTONES) {
    throw new Error("Projects may have at most 32 milestones.");
  }
}

export function canReadHistoricalEscrow(user: { id: string; role: string; roleConfirmed: boolean }, escrow: {
  clientUserId: string; freelancerUserId: string; hasMatchingHistoricalAssignment: boolean;
}): boolean {
  if (!user.roleConfirmed) return false;
  if (user.role === "client") return user.id === escrow.clientUserId;
  return user.role === "freelancer" && user.id === escrow.freelancerUserId && escrow.hasMatchingHistoricalAssignment;
}

/** Reject duplicate chain observations before writes; unique SQL constraints remain the final guard. */
export function assertUniqueEscrowTransactions(items: EscrowTxIdentity[]): void {
  const signatures = new Set<string>();
  const keys = new Set<string>();
  for (const item of items) {
    if (!item.signature || !item.idempotencyKey || signatures.has(item.signature) || keys.has(item.idempotencyKey)) {
      throw new Error("Duplicate or invalid escrow transaction identity.");
    }
    signatures.add(item.signature);
    keys.add(item.idempotencyKey);
  }
}
