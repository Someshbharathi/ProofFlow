import { NextRequest, NextResponse } from "next/server";
import { Connection, Ed25519Program, PublicKey, SystemProgram } from "@solana/web3.js";
import { decodeEscrowAccount, deriveEscrowConfigAddress, deriveProjectEscrowAddress, ESCROW_PROGRAM_ID, INSTRUCTIONS_SYSVAR_ID, reconcileEscrowSnapshot } from "@/lib/escrow/chain";
import { deriveMilestoneAllocations } from "@/lib/escrow/amounts";
import { projectUuidDigest } from "@/lib/escrow/attestation";
import { classifySignatureStatus } from "@/lib/escrow/chain";
import { parseEscrowInstruction, decodeBase58 } from "@/lib/escrow/transaction-verification";
import { readBoundedJson } from "@/lib/http/bounded-json";
import { resolveEscrowIdentity } from "@/lib/escrow/server/identity";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNATURE_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;

function localUrl(value: string | undefined): boolean {
  if (!value) return false;
  try { return ["127.0.0.1", "localhost", "::1"].includes(new URL(value).hostname); } catch { return false; }
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === request.nextUrl.origin; } catch { return false; }
}

function accountAt(keys: PublicKey[], accounts: number[], position: number): PublicKey {
  const index = accounts[position];
  if (!Number.isInteger(index) || index < 0 || index >= keys.length) throw new Error("Transaction account index is invalid.");
  return keys[index];
}

function balanceDelta(pre: number[], post: number[], keyIndex: number): bigint {
  if (!Number.isSafeInteger(pre[keyIndex]) || !Number.isSafeInteger(post[keyIndex])) throw new Error("Transaction balances are invalid.");
  return BigInt(post[keyIndex]) - BigInt(pre[keyIndex]);
}

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production" || !localUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) || !localUrl(process.env.PROOFFLOW_ESCROW_RPC_URL)) {
    return NextResponse.json({ error: "Local escrow reconciliation is unavailable." }, { status: 404 });
  }
  if (!sameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }
  const parsedBody = await readBoundedJson(request, 1024);
  if (!parsedBody.ok) return NextResponse.json({ error: parsedBody.tooLarge ? "Request body exceeds the 1024-byte limit." : "Malformed JSON request body." }, { status: parsedBody.tooLarge ? 413 : 400 });
  const body = parsedBody.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 2 ||
      typeof (body as { projectId?: unknown }).projectId !== "string" || !UUID_PATTERN.test((body as { projectId: string }).projectId) ||
      typeof (body as { signature?: unknown }).signature !== "string" || !SIGNATURE_PATTERN.test((body as { signature: string }).signature)) {
    return NextResponse.json({ error: "Request must contain a valid projectId and transaction signature." }, { status: 400 });
  }
  const { projectId, signature } = body as { projectId: string; signature: string };

  let failureStage = "identity";
  try {
    const identity = await resolveEscrowIdentity(projectId, "client");
    failureStage = "signature status and finalized transaction lookup";
    if (identity.projectStatus !== "in_progress") return NextResponse.json({ error: "Project is not eligible for escrow reconciliation." }, { status: 409 });
    const connection = new Connection(process.env.PROOFFLOW_ESCROW_RPC_URL!, "finalized");
    const signatureState = classifySignatureStatus((await connection.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0] ?? null);
    if (signatureState === "failed") return NextResponse.json({ signature, state: "failed", reconciled: false, message: "The finalized chain observation reports transaction failure." });
    if (signatureState !== "finalized") return NextResponse.json({ signature, state: signatureState, reconciled: false }, { status: 202 });
    const transaction = await connection.getTransaction(signature, { commitment: "finalized", maxSupportedTransactionVersion: 0 });
    failureStage = "transaction message verification";
    if (!transaction || !transaction.meta || transaction.meta.err !== null) return NextResponse.json({ error: "Finalized transaction details are not available for verification." }, { status: 503 });
    if (transaction.version !== "legacy") return NextResponse.json({ error: "Only the supported legacy transaction format can be reconciled." }, { status: 422 });
    const versionedMessage = transaction.transaction.message;
    if (!("accountKeys" in versionedMessage) || !("instructions" in versionedMessage)) return NextResponse.json({ error: "Transaction does not use the supported legacy message format." }, { status: 422 });
    const message = versionedMessage;
    const keys = message.accountKeys;
    if (keys.length === 0 || !keys[0].equals(new PublicKey(identity.client.walletAddress)) || !message.isAccountSigner(0) ||
        transaction.transaction.signatures[0] !== signature) return NextResponse.json({ error: "Transaction fee payer or signature does not match the verified Client." }, { status: 409 });

    const programInstructions = message.instructions.map((instruction, index) => ({ instruction, index }))
      .filter(item => keys[item.instruction.programIdIndex]?.equals(ESCROW_PROGRAM_ID));
    if (programInstructions.length !== 1) return NextResponse.json({ error: "Transaction must contain exactly one ProofFlow escrow instruction." }, { status: 409 });
    const { instruction, index: instructionIndex } = programInstructions[0];
    const instructionData = decodeBase58(instruction.data);
    const parsedInstruction = parseEscrowInstruction(instructionData);
    const config = deriveEscrowConfigAddress()[0];
    const client = new PublicKey(identity.client.walletAddress);
    const freelancer = new PublicKey(identity.freelancer.walletAddress);
    const projectDigest = projectUuidDigest(projectId);
    const expectedEscrow = deriveProjectEscrowAddress(projectDigest)[0];
    const transactionEscrow = accountAt(keys, instruction.accounts, 2);
    if (!accountAt(keys, instruction.accounts, 0).equals(client) || !accountAt(keys, instruction.accounts, 1).equals(config) ||
        !transactionEscrow.equals(expectedEscrow)) {
      return NextResponse.json({ error: "Escrow transaction accounts do not match the authenticated project identity." }, { status: 409 });
    }
    if (!accountAt(keys, instruction.accounts, 1).equals(config)) return NextResponse.json({ error: "Escrow configuration account is invalid." }, { status: 409 });

    const admin = createAdminClient();
    failureStage = "database allocation verification";
    let totalAllocated = BigInt(0);
    let milestoneAmounts: bigint[] = [];
    if (parsedInstruction.kind === "initialization") {
      const { data, error } = await admin.from("project_milestones").select("id,amount::text,sequence_number,status")
        .eq("project_id", projectId).order("sequence_number", { ascending: true });
      if (error || !data) return NextResponse.json({ error: "Project milestones could not be verified." }, { status: 503 });
      const allocation = deriveMilestoneAllocations(data);
      milestoneAmounts = allocation.milestones.map(item => item.allocatedLamports);
      totalAllocated = allocation.totalAllocatedLamports;
      if (!Buffer.from(parsedInstruction.projectId).equals(Buffer.from(projectDigest)) ||
          !Buffer.from(parsedInstruction.freelancer).equals(Buffer.from(freelancer.toBytes())) ||
          parsedInstruction.totalLamports !== totalAllocated ||
          parsedInstruction.milestoneAmounts.length !== milestoneAmounts.length ||
          parsedInstruction.milestoneAmounts.some((amount, itemIndex) => amount !== milestoneAmounts[itemIndex])) {
        return NextResponse.json({ error: "Finalized initialization terms do not match the verified project milestones." }, { status: 409 });
      }
      if (instruction.accounts.length !== 5 || !accountAt(keys, instruction.accounts, 3).equals(SystemProgram.programId) ||
          !accountAt(keys, instruction.accounts, 4).equals(INSTRUCTIONS_SYSVAR_ID)) return NextResponse.json({ error: "Initialization transaction accounts are malformed." }, { status: 409 });
    } else {
      if (parsedInstruction.kind === "deposit" && (instruction.accounts.length !== 4 || !accountAt(keys, instruction.accounts, 3).equals(SystemProgram.programId))) {
        return NextResponse.json({ error: "Deposit transaction accounts are malformed." }, { status: 409 });
      }
      if (parsedInstruction.kind === "release" && (instruction.accounts.length !== 5 ||
          !accountAt(keys, instruction.accounts, 4).equals(INSTRUCTIONS_SYSVAR_ID))) return NextResponse.json({ error: "Release transaction accounts are malformed." }, { status: 409 });
      const { data: escrow, error } = await admin.from("project_escrows")
        .select("id,escrow_address,total_allocated_lamports,total_deposited_lamports,total_released_lamports")
        .eq("project_id", projectId).maybeSingle();
      if (error || !escrow || escrow.escrow_address !== transactionEscrow.toBase58()) return NextResponse.json({ error: "Recorded escrow does not match the finalized transaction." }, { status: 409 });
      totalAllocated = BigInt(String(escrow.total_allocated_lamports));
      if (parsedInstruction.kind === "deposit") {
        if (balanceDelta(transaction.meta.preBalances, transaction.meta.postBalances, keys.findIndex(key => key.equals(transactionEscrow))) !== parsedInstruction.amountLamports) {
          return NextResponse.json({ error: "Finalized escrow balance change does not match the deposit instruction." }, { status: 409 });
        }
      } else {
        if (accountAt(keys, instruction.accounts, 3).toBase58() !== identity.freelancer.walletAddress) return NextResponse.json({ error: "Release destination does not match the verified Freelancer." }, { status: 409 });
        const freelancerIndex = keys.findIndex(key => key.equals(freelancer));
        if (freelancerIndex < 0 || balanceDelta(transaction.meta.preBalances, transaction.meta.postBalances, freelancerIndex) !== parsedInstruction.amountLamports) {
          return NextResponse.json({ error: "Finalized Freelancer balance change does not match the release instruction." }, { status: 409 });
        }
        const { data: milestone, error: milestoneError } = await admin.from("project_milestones").select("id,status")
          .eq("project_id", projectId).order("sequence_number", { ascending: true }).range(parsedInstruction.milestoneIndex, parsedInstruction.milestoneIndex).maybeSingle();
        if (milestoneError || !milestone || milestone.status !== "approved") return NextResponse.json({ error: "Release milestone approval could not be verified." }, { status: 409 });
      }
    }

    if (parsedInstruction.kind === "initialization" || parsedInstruction.kind === "release") {
      const hasPriorEd25519 = message.instructions.slice(0, instructionIndex).some(prior => keys[prior.programIdIndex]?.equals(Ed25519Program.programId));
      if (!hasPriorEd25519) return NextResponse.json({ error: "Required prior Ed25519 attestation instruction is absent." }, { status: 409 });
    }
    const expectedType = parsedInstruction.kind;
    const amountLamports = parsedInstruction.kind === "initialization" ? BigInt(0) : parsedInstruction.amountLamports;
    const milestoneIndex = parsedInstruction.kind === "release" ? parsedInstruction.milestoneIndex : null;

    failureStage = "finalized escrow account verification";
    const chainAccountInfo = await connection.getAccountInfo(transactionEscrow, "finalized");
    if (!chainAccountInfo || !chainAccountInfo.owner.equals(ESCROW_PROGRAM_ID)) return NextResponse.json({ error: "Finalized ProofFlow escrow account is unavailable." }, { status: 503 });
    const chainEscrow = decodeEscrowAccount(chainAccountInfo.data);
    if (!Buffer.from(chainEscrow.projectId).equals(Buffer.from(projectDigest)) || !chainEscrow.client.equals(client) ||
        !chainEscrow.freelancer.equals(freelancer) || chainEscrow.totalAmount !== totalAllocated) {
      return NextResponse.json({ error: "Finalized escrow account identity or allocation does not match the verified project." }, { status: 409 });
    }
    if (parsedInstruction.kind === "initialization") {
      const escrowIndex = keys.findIndex(key => key.equals(transactionEscrow));
      if (escrowIndex < 0 || balanceDelta(transaction.meta.preBalances, transaction.meta.postBalances, escrowIndex) !== chainEscrow.rentReserve ||
          chainEscrow.depositedAmount !== BigInt(0) || chainEscrow.releasedAmount !== BigInt(0) || chainEscrow.status !== "initialized") {
        return NextResponse.json({ error: "Finalized initialization account state does not match the transaction." }, { status: 409 });
      }
    } else if (parsedInstruction.kind === "deposit") {
      if (chainEscrow.depositedAmount < amountLamports || chainEscrow.releasedAmount > chainEscrow.depositedAmount) return NextResponse.json({ error: "Finalized escrow state does not include the deposit." }, { status: 409 });
    } else if (chainEscrow.milestones[milestoneIndex!]?.status !== "released" || chainEscrow.releasedAmount < amountLamports) {
      return NextResponse.json({ error: "Finalized escrow state does not include the milestone release." }, { status: 409 });
    }

    const { data: transactionId, error: reconcileError } = await admin.rpc("reconcile_finalized_project_escrow_transaction", {
      p_project_id: projectId, p_transaction_signature: signature, p_transaction_type: expectedType,
      p_amount_lamports: amountLamports.toString(), p_milestone_index: milestoneIndex,
      p_escrow_address: transactionEscrow.toBase58(),
    });
    if (reconcileError || !transactionId) {
      console.error("[ProofFlow] Finalized reconciliation RPC failed:", { code: reconcileError?.code ?? "missing_result" });
      return NextResponse.json({ error: "The finalized transaction was verified but local database reconciliation needs a retry." }, { status: 503 });
    }

    const [escrowResult, escrowMilestonesResult] = await Promise.all([
      admin.from("project_escrows").select("client_wallet_address,freelancer_wallet_address,total_allocated_lamports,total_deposited_lamports,total_released_lamports").eq("project_id", projectId).single(),
      admin.from("project_escrow_milestones").select("allocated_lamports").eq("project_id", projectId).order("onchain_index", { ascending: true }),
    ]);
    if (escrowResult.error || escrowMilestonesResult.error || !escrowResult.data || !escrowMilestonesResult.data) {
      return NextResponse.json({ error: "Database reconciliation succeeded; a fresh consistency read is required." }, { status: 503 });
    }
    const snapshotMismatches = reconcileEscrowSnapshot(chainEscrow, {
      clientWallet: escrowResult.data.client_wallet_address, freelancerWallet: escrowResult.data.freelancer_wallet_address,
      totalAllocatedLamports: BigInt(String(escrowResult.data.total_allocated_lamports)),
      totalDepositedLamports: BigInt(String(escrowResult.data.total_deposited_lamports)),
      totalReleasedLamports: BigInt(String(escrowResult.data.total_released_lamports)),
      milestoneAllocations: escrowMilestonesResult.data.map(item => BigInt(String(item.allocated_lamports))),
    });
    if (snapshotMismatches.length) return NextResponse.json({ error: "Reconciled database snapshot does not match finalized chain state.", mismatches: snapshotMismatches }, { status: 409 });
    return NextResponse.json({ signature, transactionId, transactionType: expectedType, state: "finalized", reconciled: true, amountLamports: amountLamports.toString(), escrowAddress: transactionEscrow.toBase58() });
  } catch (error) {
    console.error("[ProofFlow] Escrow reconciliation failed:", { stage: failureStage, errorName: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Transaction could not be verified and reconciled for this local project." }, { status: 403 });
  }
}
