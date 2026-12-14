import { MAX_ESCROW_MILESTONES, SOLANA_U64_MAX } from "./amounts.ts";

const INITIALIZE = Uint8Array.from([243, 160, 77, 153, 11, 92, 48, 209]);
const DEPOSIT = Uint8Array.from([226, 112, 158, 176, 178, 118, 153, 128]);
const RELEASE = Uint8Array.from([56, 2, 199, 164, 184, 108, 167, 222]);
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export type ParsedEscrowInstruction =
  | { kind: "initialization"; projectId: Uint8Array; freelancer: Uint8Array; totalLamports: bigint; milestoneAmounts: bigint[]; nonce: Uint8Array; expiresAtSlot: bigint }
  | { kind: "deposit"; amountLamports: bigint }
  | { kind: "release"; milestoneIndex: number; amountLamports: bigint; nonce: Uint8Array; expiresAtSlot: bigint };

/** Strict Base58 decoding for Solana RPC signatures and compiled instructions. */
export function decodeBase58(value: string): Uint8Array {
  if (!value || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(value)) throw new Error("Invalid Base58 value.");
  let number = BigInt(0);
  for (const character of value) {
    const digit = BASE58.indexOf(character);
    if (digit < 0) throw new Error("Invalid Base58 value.");
    number = number * BigInt(58) + BigInt(digit);
  }
  const bytes: number[] = [];
  while (number > BigInt(0)) {
    bytes.unshift(Number(number & BigInt(255)));
    number >>= BigInt(8);
  }
  let leadingZeroes = 0;
  while (leadingZeroes < value.length && value[leadingZeroes] === "1") leadingZeroes += 1;
  return Uint8Array.from([...Array(leadingZeroes).fill(0), ...bytes]);
}

function readU64(data: Uint8Array, offset: number): bigint {
  if (offset < 0 || offset + 8 > data.length) throw new Error("Escrow instruction data is truncated.");
  let result = BigInt(0);
  for (let i = 7; i >= 0; i -= 1) result = result * BigInt(256) + BigInt(data[offset + i]);
  return result;
}

function equalPrefix(data: Uint8Array, prefix: Uint8Array): boolean {
  return data.length >= prefix.length && prefix.every((byte, index) => data[index] === byte);
}

/** Parse only the pinned ProofFlow Anchor instructions used by this MVP. */
export function parseEscrowInstruction(data: Uint8Array): ParsedEscrowInstruction {
  if (!(data instanceof Uint8Array) || data.length < 8) throw new Error("Escrow instruction data is missing.");
  if (equalPrefix(data, INITIALIZE)) {
    if (data.length < 8 + 32 + 32 + 8 + 4 + 8 + 32 + 8) throw new Error("Initialize instruction data is truncated.");
    let offset = 8;
    const projectId = data.slice(offset, offset += 32);
    const freelancer = data.slice(offset, offset += 32);
    const totalLamports = readU64(data, offset); offset += 8;
    const count = new DataView(data.buffer, data.byteOffset + offset, 4).getUint32(0, true); offset += 4;
    if (count < 1 || count > MAX_ESCROW_MILESTONES || offset + count * 8 + 40 !== data.length) throw new Error("Initialize milestone count or instruction size is invalid.");
    const milestoneAmounts = Array.from({ length: count }, () => { const amount = readU64(data, offset); offset += 8; return amount; });
    const nonce = data.slice(offset, offset += 32);
    const expiresAtSlot = readU64(data, offset);
    if (projectId.every(byte => byte === 0) || nonce.every(byte => byte === 0) || milestoneAmounts.some(amount => amount === BigInt(0)) ||
        milestoneAmounts.reduce((sum, amount) => sum + amount, BigInt(0)) !== totalLamports || totalLamports > SOLANA_U64_MAX || expiresAtSlot === BigInt(0)) {
      throw new Error("Initialize instruction fields are invalid.");
    }
    return { kind: "initialization", projectId, freelancer, totalLamports, milestoneAmounts, nonce, expiresAtSlot };
  }
  if (equalPrefix(data, DEPOSIT)) {
    if (data.length !== 16) throw new Error("Deposit instruction has an unexpected size.");
    const amountLamports = readU64(data, 8);
    if (amountLamports === BigInt(0) || amountLamports > SOLANA_U64_MAX) throw new Error("Deposit amount is invalid.");
    return { kind: "deposit", amountLamports };
  }
  if (equalPrefix(data, RELEASE)) {
    if (data.length !== 57) throw new Error("Release instruction has an unexpected size.");
    const milestoneIndex = data[8];
    const amountLamports = readU64(data, 9);
    const nonce = data.slice(17, 49);
    const expiresAtSlot = readU64(data, 49);
    if (milestoneIndex >= MAX_ESCROW_MILESTONES || amountLamports === BigInt(0) || amountLamports > SOLANA_U64_MAX ||
        nonce.every(byte => byte === 0) || expiresAtSlot === BigInt(0)) throw new Error("Release instruction fields are invalid.");
    return { kind: "release", milestoneIndex, amountLamports, nonce, expiresAtSlot };
  }
  throw new Error("Transaction does not contain a supported ProofFlow escrow instruction.");
}
