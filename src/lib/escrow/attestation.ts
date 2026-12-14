import { createHash, randomBytes } from "node:crypto";
import { Ed25519Program, Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import nacl from "tweetnacl";
import { ESCROW_PROGRAM_ID, deriveProjectEscrowAddress } from "./chain.ts";
import { MAX_ESCROW_MILESTONES, SOLANA_U64_MAX } from "./amounts.ts";

const INITIALIZE_DOMAIN = Buffer.from("PROOFFLOW::ESCROW::INITIALIZE_V1\0", "utf8");
const RELEASE_DOMAIN = Buffer.from("PROOFFLOW::ESCROW::RELEASE_MILESTONE::V1\0", "utf8");
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function projectUuidDigest(projectId: string): Uint8Array {
  if (!UUID_PATTERN.test(projectId)) throw new Error("Project id must be a canonical UUID.");
  const uuidBytes = Buffer.from(projectId.replaceAll("-", ""), "hex");
  if (uuidBytes.length !== 16) throw new Error("Project id is invalid.");
  return createHash("sha256").update(uuidBytes).digest();
}

export function createEscrowNonce(): Uint8Array { return new Uint8Array(randomBytes(32)); }

function encodeU64(value: bigint): Buffer {
  if (typeof value !== "bigint" || value <= BigInt(0) || value > SOLANA_U64_MAX) throw new Error("Attestation amount and expiry must be positive u64 values.");
  const result = Buffer.alloc(8);
  result.writeBigUInt64LE(value);
  return result;
}

export function buildInitializationAuthorizationMessage(input: {
  escrow: PublicKey;
  projectId: Uint8Array;
  client: PublicKey;
  freelancer: PublicKey;
  releaseAuthority: PublicKey;
  milestoneAmounts: bigint[];
  nonce: Uint8Array;
  expiresAtSlot: bigint;
  programId?: PublicKey;
}): Buffer {
  const programId = input.programId ?? ESCROW_PROGRAM_ID;
  if (input.projectId.length !== 32 || input.projectId.every(byte => byte === 0) || input.nonce.length !== 32 || input.nonce.every(byte => byte === 0)) throw new Error("Project id and nonce must be nonzero 32-byte values.");
  if (input.client.equals(input.freelancer)) throw new Error("Client and Freelancer must differ.");
  if (!input.milestoneAmounts.length || input.milestoneAmounts.length > MAX_ESCROW_MILESTONES) throw new Error("Escrow must have between 1 and 32 milestone allocations.");
  const total = input.milestoneAmounts.reduce((sum, amount) => sum + amount, BigInt(0));
  const amounts = input.milestoneAmounts.map(encodeU64);
  if (total > SOLANA_U64_MAX) throw new Error("Milestone allocation total exceeds the u64 limit.");
  const [derivedEscrow] = deriveProjectEscrowAddress(input.projectId, programId);
  if (!derivedEscrow.equals(input.escrow)) throw new Error("Escrow PDA does not match the project identifier.");
  return Buffer.concat([
    INITIALIZE_DOMAIN, programId.toBuffer(), input.escrow.toBuffer(), Buffer.from(input.projectId),
    input.client.toBuffer(), input.freelancer.toBuffer(), encodeU64(total), Buffer.from([amounts.length]),
    ...amounts, input.releaseAuthority.toBuffer(), Buffer.from(input.nonce), encodeU64(input.expiresAtSlot),
  ]);
}

export function buildReleaseAuthorizationMessage(input: {
  escrow: PublicKey;
  projectId: Uint8Array;
  milestoneIndex: number;
  amountLamports: bigint;
  client: PublicKey;
  freelancer: PublicKey;
  releaseAuthority: PublicKey;
  nonce: Uint8Array;
  expiresAtSlot: bigint;
  programId?: PublicKey;
}): Buffer {
  if (!Number.isInteger(input.milestoneIndex) || input.milestoneIndex < 0 || input.milestoneIndex >= MAX_ESCROW_MILESTONES ||
      input.projectId.length !== 32 || input.nonce.length !== 32 || input.nonce.every(byte => byte === 0)) throw new Error("Release attestation fields are invalid.");
  const programId = input.programId ?? ESCROW_PROGRAM_ID;
  return Buffer.concat([
    RELEASE_DOMAIN, programId.toBuffer(), input.escrow.toBuffer(), Buffer.from(input.projectId),
    Buffer.from([input.milestoneIndex]), encodeU64(input.amountLamports), input.client.toBuffer(),
    input.freelancer.toBuffer(), input.releaseAuthority.toBuffer(), Buffer.from(input.nonce), encodeU64(input.expiresAtSlot),
  ]);
}

export function signLocalAttestation(message: Uint8Array, attestor: Keypair): Uint8Array {
  if (!(message instanceof Uint8Array) || message.length === 0) throw new Error("Attestation message is required.");
  return nacl.sign.detached(message, attestor.secretKey);
}

/** Build the canonical Ed25519 precompile instruction consumed by the on-chain program. */
export function buildEd25519AttestationInstruction(authority: PublicKey, message: Uint8Array, signature: Uint8Array): TransactionInstruction {
  if (message.length === 0 || signature.length !== 64) throw new Error("Ed25519 attestation has an invalid message or signature length.");
  return Ed25519Program.createInstructionWithPublicKey({ publicKey: authority.toBytes(), message, signature });
}

/** Local-only signer loader. Production signing is deliberately unavailable in this MVP. */
export function loadLocalEscrowAttestor(): Keypair {
  if (process.env.NODE_ENV === "production") throw new Error("Local escrow attestation is disabled in production.");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rpcUrl = process.env.PROOFFLOW_ESCROW_RPC_URL;
  const secret = process.env.PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64;
  if (!supabaseUrl || !rpcUrl || !secret) throw new Error("Local escrow attestor configuration is unavailable.");
  const localHost = (value: string) => ["127.0.0.1", "localhost", "::1"].includes(new URL(value).hostname);
  if (!localHost(supabaseUrl) || !localHost(rpcUrl)) throw new Error("Local escrow attestation requires loopback Supabase and Solana endpoints.");
  const secretKey = Buffer.from(secret, "base64");
  if (secretKey.length !== 64) throw new Error("Local attestor keypair must contain exactly 64 bytes.");
  return Keypair.fromSecretKey(secretKey);
}
