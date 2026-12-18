import { createHash, randomBytes } from "node:crypto";
import { PublicKey, SystemProgram, TransactionInstruction, type Keypair } from "@solana/web3.js";
import { ESCROW_PROGRAM_ID as programId, INSTRUCTIONS_SYSVAR_ID, deriveProjectEscrowAddress } from "./chain.ts";
import { buildEd25519AttestationInstruction, signLocalAttestation } from "./attestation.ts";

export const operations = ["accept", "deposit", "release", "propose", "confirm", "dispute", "respond",
  "voteRefund", "voteRelease", "appeal", "execute", "challenge", "escalate", "close", "withdrawProposal",
  "finalizeNoQuorum", "offerSettlement", "confirmSettlement"] as const;
export const phases = ["pending", "released", "refunded", "disputed", "proposed", "appealed", "inactive", "review", "unresolved", "settled"] as const;
export type Action = typeof operations[number] | "open";
export const hash = (...parts: Uint8Array[]) => createHash("sha256").update(Buffer.concat(parts)).digest();
export const discriminator = (name: string) => hash(Buffer.from(name)).subarray(0,8);
export const councilAddress = PublicKey.findProgramAddressSync([Buffer.from("council-v2")], programId)[0];

export function addresses(project: Uint8Array) {
  const agreement = deriveProjectEscrowAddress(project)[0];
  const vault = PublicKey.findProgramAddressSync([Buffer.from("vault-v2"), agreement.toBuffer()], programId)[0];
  return { agreement, vault };
}

export const u64 = (value: bigint) => {
  const data = Buffer.alloc(8);
  data.writeBigUInt64LE(value);
  return data;
};

export function settlementCommitment(project: Uint8Array, client: PublicKey, freelancer: PublicKey,
  index: number, clientAmount: bigint, freelancerAmount: bigint) {
  if (!Number.isInteger(index) || index < 0 || index > 31 || clientAmount < BigInt(0) || freelancerAmount < BigInt(0))
    throw new Error("Bad settlement terms.");
  const { agreement } = addresses(project);
  return hash(Buffer.from("PROOFFLOW::MUTUAL_SETTLEMENT::V1"), programId.toBuffer(), agreement.toBuffer(), project,
    Buffer.from([index]), client.toBuffer(), u64(clientAmount), freelancer.toBuffer(), u64(freelancerAmount));
}

function reader(data: Buffer, account: string) {
  if (!data.subarray(0,8).equals(discriminator("account:" + account))) throw new Error("Unexpected lifecycle account.");
  let offset = 8;
  const take = (length: number) => {
    if (offset + length > data.length) throw new Error("Truncated lifecycle account.");
    offset += length;
    return data.subarray(offset-length, offset);
  };
  return { take, key: () => new PublicKey(take(32)), value: () => take(8).readBigUInt64LE(),
    byte: () => take(1).readUInt8() };
}

export function decodeCouncil(data: Buffer) {
  const r = reader(data, "Council");
  return { governors: Array.from({ length: 3 }, r.key), arbiters: Array.from({ length: 3 }, r.key),
    signer: r.key(), pending: r.key(), epoch: r.value(), suspended: r.byte() === 1, readyTime: r.value(), readySlot: r.value() };
}

export function decodeAgreement(data: Buffer) {
  const r = reader(data, "Agreement");
  const project = r.take(32), client = r.key(), freelancer = r.key();
  const deadline = r.value(), reserve = r.value(), revision = r.value();
  const accepted = r.byte() === 1, closed = r.byte() === 1, cancellation = r.key();
  const count = r.take(4).readUInt32LE();
  if (!count || count > 32) throw new Error("Invalid allocation count.");
  const items = Array.from({ length: count }, () => {
    const amount = r.value(), deposited = r.value(), phase = phases[r.byte()];
    const until = r.value(), opener = r.key(), claim = r.take(32), votes = [...r.take(3)], rawAward = r.byte(), response = r.take(32);
    const award = rawAward & 0x3f, settlementOffered = (rawAward & 0x40) !== 0, appealed = (rawAward & 0x80) !== 0;
    if (!phase || !amount || deposited > amount || (phase === "released" && deposited !== amount) ||
        award > 2 || votes.some(v => v > 2) ||
        (settlementOffered && !["unresolved","settled"].includes(phase)) ||
        (phase === "settled" && !settlementOffered)) throw new Error("Invalid lifecycle allocation.");
    let settlementClientAmount = BigInt(0), settlementFreelancerAmount = BigInt(0);
    if (settlementOffered || phase === "settled") {
      settlementClientAmount = until;
      if (settlementClientAmount > deposited) throw new Error("Invalid settlement allocation.");
      settlementFreelancerAmount = deposited - settlementClientAmount;
    }
    return { amount, deposited, phase, until, opener, claim, votes, award, appealed, response,
      settlementOffered, settlementClientAmount, settlementFreelancerAmount };
  });
  const sum = (fn: (i: typeof items[number]) => bigint) => items.reduce((n, i) => n + fn(i), BigInt(0));
  const total = sum(i => i.amount), deposited = sum(i => i.deposited);
  const released = sum(i => i.phase === "released" ? i.amount : BigInt(0));
  const refunded = sum(i => i.phase === "refunded" ? i.deposited : BigInt(0));
  const settledClient = sum(i => i.phase === "settled" ? i.settlementClientAmount : BigInt(0));
  const settledFreelancer = sum(i => i.phase === "settled" ? i.settlementFreelancerAmount : BigInt(0));
  const outstanding = deposited - released - refunded - settledClient - settledFreelancer;
  if (closed && (outstanding || items.some(i => !["released","refunded","settled"].includes(i.phase)))) throw new Error("Unsafe closure.");
  return { project, client, freelancer, deadline, reserve, revision, accepted, closed, cancellation, items,
    total, deposited, released, refunded, settledClient, settledFreelancer, outstanding };
}
export type Agreement = ReturnType<typeof decodeAgreement>;
export type Council = ReturnType<typeof decodeCouncil>;

export function actionKeys(project: Uint8Array, actor: PublicKey, client: PublicKey, freelancer: PublicKey, opening: boolean) {
  const { agreement, vault } = addresses(project);
  const key = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
  return [key(actor,true,true),key(councilAddress),key(agreement,true),key(vault,true),
    ...(opening ? [] : [key(client,true),key(freelancer,true)]),key(SystemProgram.programId),key(INSTRUCTIONS_SYSVAR_ID)];
}
export function instructions(input: {
  project: Uint8Array; actor: PublicKey; client: PublicKey; freelancer: PublicKey; epoch: bigint; validUntil: bigint;
  attestor?: Keypair;
} & ({ action: "open"; deadline: bigint; amounts: bigint[] } |
  { action: Exclude<Action,"open">; revision: bigint; index: number; amount: bigint; commitment: Uint8Array;
    settlementClientAmount?: bigint; settlementFreelancerAmount?: bigint })) {
  const { project, actor, client, freelancer, action, epoch, validUntil, attestor } = input;
  if (project.length !== 32) throw new Error("Bad project digest.");
  let payload: Buffer;
  if (input.action === "open") {
    if (!actor.equals(client) || !input.amounts.length || input.amounts.length > 32 ||
        input.amounts.some(v => v <= BigInt(0))) throw new Error("Bad opening terms.");
    const count = Buffer.alloc(4);
    count.writeUInt32LE(input.amounts.length);
    payload = Buffer.concat([project,freelancer.toBuffer(),u64(input.deadline),count,...input.amounts.map(u64),
      u64(epoch),u64(validUntil),randomBytes(32)]);
  } else {
    const op = operations.indexOf(input.action);
    if (op < 0 || !Number.isInteger(input.index) || input.index < 0 || input.index > 31 ||
        input.commitment.length !== 32) throw new Error("Bad command.");
    payload = Buffer.concat([u64(input.revision),u64(epoch),Buffer.from([op,input.index]),
      u64(input.amount),u64(input.settlementClientAmount ?? BigInt(0)),
      u64(input.settlementFreelancerAmount ?? BigInt(0)),input.commitment,u64(validUntil)]);
  }
  const opening = action === "open";
  const ix = new TransactionInstruction({ programId, keys: actionKeys(project,actor,client,freelancer,opening),
    data: Buffer.concat([discriminator(opening ? "global:open_agreement" : "global:lifecycle_action"),payload]) });
  if (!opening && action !== "release") return [ix];
  if (!attestor) throw new Error("Missing local attestor.");
  const message = hash(Buffer.from("PROOFFLOW::LOCAL::V2"),Buffer.from([opening ? 0 : 1]),
    programId.toBuffer(),actor.toBuffer(),project,payload);
  return [buildEd25519AttestationInstruction(attestor.publicKey,message,signLocalAttestation(message,attestor)),ix];
}
