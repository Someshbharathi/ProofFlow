import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import type { Connection } from "@solana/web3.js";
import { MAX_ESCROW_MILESTONES, SOLANA_U64_MAX } from "./amounts.ts";

export const ESCROW_PROGRAM_ID = new PublicKey("9g9oKTmG9QdeEPgmHGKkjm6RW1vt5Bc1uvAzqDH79suE");
export const INSTRUCTIONS_SYSVAR_ID = new PublicKey("Sysvar1nstructions1111111111111111111111111");
const CONFIG_SEED = Buffer.from("config");
const ESCROW_SEED = Buffer.from("escrow");
const ESCROW_DISCRIMINATOR = Uint8Array.from([31, 213, 123, 187, 186, 22, 218, 155]);
const INITIALIZE_ESCROW_DISCRIMINATOR = Uint8Array.from([243, 160, 77, 153, 11, 92, 48, 209]);
const DEPOSIT_ESCROW_DISCRIMINATOR = Uint8Array.from([226, 112, 158, 176, 178, 118, 153, 128]);
const RELEASE_MILESTONE_DISCRIMINATOR = Uint8Array.from([56, 2, 199, 164, 184, 108, 167, 222]);
const CONFIG_DISCRIMINATOR = Uint8Array.from([207, 91, 250, 28, 152, 179, 215, 209]);

export type DecodedEscrowConfig = {
  trustedReleaseAuthority: PublicKey;
  pendingReleaseAuthority: PublicKey;
  rotationNotBeforeSlot: bigint;
  initializedBy: PublicKey;
  createdAt: bigint;
  bump: number;
};

/** Decode the pinned ProtocolConfig layout. Validate account ownership separately. */
export function decodeEscrowConfigAccount(data: Uint8Array): DecodedEscrowConfig {
  if (!(data instanceof Uint8Array) || data.length !== 8 + 32 + 32 + 8 + 32 + 8 + 1 ||
      !CONFIG_DISCRIMINATOR.every((byte, index) => data[index] === byte)) {
    throw new Error("Account is not a valid ProofFlow escrow config.");
  }
  const cursor = { offset: 8 };
  const trustedReleaseAuthority = new PublicKey(readBytes(data, cursor, 32));
  const pendingReleaseAuthority = new PublicKey(readBytes(data, cursor, 32));
  const rotationNotBeforeSlot = readUnsigned(data, cursor, 8);
  const initializedBy = new PublicKey(readBytes(data, cursor, 32));
  const createdAt = BigInt.asIntN(64, readUnsigned(data, cursor, 8));
  const bump = Number(readUnsigned(data, cursor, 1));
  return { trustedReleaseAuthority, pendingReleaseAuthority, rotationNotBeforeSlot, initializedBy, createdAt, bump };
}

export type DecodedEscrowAccount = {
  projectId: Uint8Array;
  client: PublicKey;
  freelancer: PublicKey;
  totalAmount: bigint;
  depositedAmount: bigint;
  releasedAmount: bigint;
  milestoneCount: number;
  milestones: Array<{ amount: bigint; status: "pending" | "released" }>;
  usedNonces: Uint8Array[];
  status: "initialized" | "partially_funded" | "funded" | "partially_released" | "complete";
  createdAt: bigint;
  rentReserve: bigint;
  bump: number;
};

/** Derive the program configuration PDA for the pinned program id. */
export function deriveEscrowConfigAddress(programId = ESCROW_PROGRAM_ID): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([CONFIG_SEED], programId);
}

/** Derive an escrow PDA from the stable 32-byte application project digest. */
export function deriveProjectEscrowAddress(projectId: Uint8Array, programId = ESCROW_PROGRAM_ID): [PublicKey, number] {
  if (projectId.length !== 32 || projectId.every(byte => byte === 0)) throw new Error("Project id must be a nonzero 32-byte digest.");
  return PublicKey.findProgramAddressSync([ESCROW_SEED, Buffer.from(projectId)], programId);
}

function readUnsigned(data: Uint8Array, cursor: { offset: number }, bytes: number): bigint {
  if (cursor.offset + bytes > data.length) throw new Error("Escrow account data is truncated.");
  let result = BigInt(0);
  for (let i = bytes - 1; i >= 0; i -= 1) result = result * BigInt(256) + BigInt(data[cursor.offset + i]);
  cursor.offset += bytes;
  return result;
}

function readBytes(data: Uint8Array, cursor: { offset: number }, length: number): Uint8Array {
  if (cursor.offset + length > data.length) throw new Error("Escrow account data is truncated.");
  const result = data.slice(cursor.offset, cursor.offset + length);
  cursor.offset += length;
  return result;
}

/** Decode only the pinned Anchor Escrow account layout. This does not validate ownership or chain finality. */
export function decodeEscrowAccount(data: Uint8Array): DecodedEscrowAccount {
  if (!(data instanceof Uint8Array) || data.length < 8) throw new Error("Escrow account data is missing or invalid.");
  if (!ESCROW_DISCRIMINATOR.every((byte, index) => data[index] === byte)) throw new Error("Account discriminator is not a ProofFlow escrow.");
  const cursor = { offset: 8 };
  const projectId = readBytes(data, cursor, 32);
  const client = new PublicKey(readBytes(data, cursor, 32));
  const freelancer = new PublicKey(readBytes(data, cursor, 32));
  const totalAmount = readUnsigned(data, cursor, 8);
  const depositedAmount = readUnsigned(data, cursor, 8);
  const releasedAmount = readUnsigned(data, cursor, 8);
  const milestoneCount = Number(readUnsigned(data, cursor, 1));
  const milestoneLength = Number(readUnsigned(data, cursor, 4));
  if (milestoneCount < 1 || milestoneCount > MAX_ESCROW_MILESTONES || milestoneLength !== milestoneCount) throw new Error("Escrow milestone count is invalid.");
  const milestones = Array.from({ length: milestoneLength }, () => {
    const amount = readUnsigned(data, cursor, 8);
    const statusValue = Number(readUnsigned(data, cursor, 1));
    if (statusValue > 1) throw new Error("Escrow milestone status is invalid.");
    return { amount, status: statusValue === 0 ? "pending" as const : "released" as const };
  });
  const nonceCount = Number(readUnsigned(data, cursor, 4));
  if (nonceCount > milestoneCount) throw new Error("Escrow nonce count exceeds milestone capacity.");
  const usedNonces = Array.from({ length: nonceCount }, () => readBytes(data, cursor, 32));
  const statusValue = Number(readUnsigned(data, cursor, 1));
  const statuses = ["initialized", "partially_funded", "funded", "partially_released", "complete"] as const;
  if (statusValue >= statuses.length) throw new Error("Escrow status is invalid.");
  const createdAt = BigInt.asIntN(64, readUnsigned(data, cursor, 8));
  const rentReserve = readUnsigned(data, cursor, 8);
  const bump = Number(readUnsigned(data, cursor, 1));
  if (data.subarray(cursor.offset).some(byte => byte !== 0)) throw new Error("Escrow account data has unexpected nonzero trailing bytes.");
  if (totalAmount <= BigInt(0) || depositedAmount > totalAmount || releasedAmount > depositedAmount) throw new Error("Escrow accounting values are inconsistent.");
  if (milestones.reduce((sum, milestone) => sum + milestone.amount, BigInt(0)) !== totalAmount) throw new Error("Escrow allocation total does not match its milestones.");
  return { projectId, client, freelancer, totalAmount, depositedAmount, releasedAmount, milestoneCount, milestones, usedNonces, status: statuses[statusValue], createdAt, rentReserve, bump };
}

function encodeU64(value: bigint): Uint8Array {
  if (typeof value !== "bigint" || value <= BigInt(0) || value > SOLANA_U64_MAX) throw new Error("Amount must be a positive u64 lamport value.");
  const bytes = new Uint8Array(8);
  let rest = value;
  for (let i = 0; i < bytes.length; i += 1) { bytes[i] = Number(rest & BigInt(255)); rest >>= BigInt(8); }
  return bytes;
}

function concat(...parts: Uint8Array[]): Buffer { return Buffer.concat(parts.map(part => Buffer.from(part))); }

/** Build an unsigned initialization instruction. Callers must obtain wallet consent separately. */
export function buildInitializeEscrowInstruction(input: {
  client: PublicKey;
  freelancer: PublicKey;
  projectId: Uint8Array;
  milestoneAmounts: bigint[];
  nonce: Uint8Array;
  expiresAtSlot: bigint;
}, programId = ESCROW_PROGRAM_ID): TransactionInstruction {
  if (input.client.equals(input.freelancer)) throw new Error("Client and Freelancer wallets must differ.");
  if (input.projectId.length !== 32 || input.projectId.every(byte => byte === 0) || input.nonce.length !== 32 || input.nonce.every(byte => byte === 0)) throw new Error("Project id and nonce must be nonzero 32-byte values.");
  if (!input.milestoneAmounts.length || input.milestoneAmounts.length > MAX_ESCROW_MILESTONES) throw new Error("Escrow must contain between 1 and 32 milestones.");
  const amounts = input.milestoneAmounts.map(encodeU64);
  const total = input.milestoneAmounts.reduce((sum, amount) => sum + amount, BigInt(0));
  if (total > SOLANA_U64_MAX) throw new Error("Total allocation exceeds the u64 limit.");
  if (input.expiresAtSlot <= BigInt(0) || input.expiresAtSlot > SOLANA_U64_MAX) throw new Error("Expiry slot must be a positive u64.");
  const [config] = deriveEscrowConfigAddress(programId);
  const [escrow] = deriveProjectEscrowAddress(input.projectId, programId);
  const len = Buffer.alloc(4); len.writeUInt32LE(amounts.length);
  const data = concat(INITIALIZE_ESCROW_DISCRIMINATOR, input.projectId, input.freelancer.toBytes(), encodeU64(total), len, ...amounts, input.nonce, encodeU64(input.expiresAtSlot));
  return new TransactionInstruction({ programId, keys: [
    { pubkey: input.client, isSigner: true, isWritable: true },
    { pubkey: config, isSigner: false, isWritable: false },
    { pubkey: escrow, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: INSTRUCTIONS_SYSVAR_ID, isSigner: false, isWritable: false },
  ], data });
}

/** Build an unsigned deposit instruction. This helper never signs or submits the instruction. */
export function buildDepositEscrowInstruction(input: { client: PublicKey; escrow: PublicKey; amountLamports: bigint }, programId = ESCROW_PROGRAM_ID): TransactionInstruction {
  const [config] = deriveEscrowConfigAddress(programId);
  return new TransactionInstruction({ programId, keys: [
    { pubkey: input.client, isSigner: true, isWritable: true },
    { pubkey: config, isSigner: false, isWritable: false },
    { pubkey: input.escrow, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ], data: concat(DEPOSIT_ESCROW_DISCRIMINATOR, encodeU64(input.amountLamports)) });
}

/** Build an unsigned, client-authorized milestone release instruction. */
export function buildReleaseMilestoneInstruction(input: {
  client: PublicKey;
  freelancer: PublicKey;
  escrow: PublicKey;
  milestoneIndex: number;
  amountLamports: bigint;
  nonce: Uint8Array;
  expiresAtSlot: bigint;
}, programId = ESCROW_PROGRAM_ID): TransactionInstruction {
  if (!Number.isInteger(input.milestoneIndex) || input.milestoneIndex < 0 || input.milestoneIndex >= MAX_ESCROW_MILESTONES) {
    throw new Error("Milestone index must be between 0 and 31.");
  }
  if (input.nonce.length !== 32 || input.nonce.every(byte => byte === 0)) throw new Error("Release nonce must be a nonzero 32-byte value.");
  if (input.expiresAtSlot <= BigInt(0) || input.expiresAtSlot > SOLANA_U64_MAX) throw new Error("Expiry slot must be a positive u64.");
  const [config] = deriveEscrowConfigAddress(programId);
  return new TransactionInstruction({ programId, keys: [
    { pubkey: input.client, isSigner: true, isWritable: false },
    { pubkey: config, isSigner: false, isWritable: false },
    { pubkey: input.escrow, isSigner: false, isWritable: true },
    { pubkey: input.freelancer, isSigner: false, isWritable: true },
    { pubkey: INSTRUCTIONS_SYSVAR_ID, isSigner: false, isWritable: false },
  ], data: concat(RELEASE_MILESTONE_DISCRIMINATOR, Buffer.from([input.milestoneIndex]), encodeU64(input.amountLamports), input.nonce, encodeU64(input.expiresAtSlot)) });
}

export type SignatureStatus = { confirmationStatus?: "processed" | "confirmed" | "finalized" | null; err?: unknown | null } | null;
export type ReconciliationState = "not_found" | "pending" | "confirmed" | "finalized" | "failed";

/** Classify an RPC signature status. Finalized chain state remains the settlement authority. */
export function classifySignatureStatus(status: SignatureStatus): ReconciliationState {
  if (status === null) return "not_found";
  if (status.err != null) return status.confirmationStatus === "finalized" ? "failed" : "pending";
  if (status.confirmationStatus === "finalized") return "finalized";
  if (status.confirmationStatus === "confirmed") return "confirmed";
  return "pending";
}

/** Read a signature from the caller-selected Solana Connection; this helper never submits transactions. */
export async function readSignatureStatus(connection: Pick<Connection, "getSignatureStatuses">, signature: string): Promise<ReconciliationState> {
  if (!signature.trim()) throw new Error("Transaction signature is required.");
  const response = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
  return classifySignatureStatus(response.value[0] ?? null);
}

export type EscrowSnapshot = {
  clientWallet: string;
  freelancerWallet: string;
  totalAllocatedLamports: bigint;
  totalDepositedLamports: bigint;
  totalReleasedLamports: bigint;
  milestoneAllocations: bigint[];
};

/** Compare indexed database fields with a decoded chain account and return field-level mismatches. */
export function reconcileEscrowSnapshot(chain: DecodedEscrowAccount, indexed: EscrowSnapshot): string[] {
  const mismatches: string[] = [];
  if (chain.client.toBase58() !== indexed.clientWallet) mismatches.push("client_wallet");
  if (chain.freelancer.toBase58() !== indexed.freelancerWallet) mismatches.push("freelancer_wallet");
  if (chain.totalAmount !== indexed.totalAllocatedLamports) mismatches.push("total_allocated_lamports");
  if (chain.depositedAmount !== indexed.totalDepositedLamports) mismatches.push("total_deposited_lamports");
  if (chain.releasedAmount !== indexed.totalReleasedLamports) mismatches.push("total_released_lamports");
  if (chain.milestones.length !== indexed.milestoneAllocations.length || chain.milestones.some((milestone, index) => milestone.amount !== indexed.milestoneAllocations[index])) {
    mismatches.push("milestone_allocations");
  }
  return mismatches;
}
