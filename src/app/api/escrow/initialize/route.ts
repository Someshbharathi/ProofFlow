import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { readBoundedJson } from "@/lib/http/bounded-json";
import { buildEd25519AttestationInstruction, buildInitializationAuthorizationMessage, createEscrowNonce, loadLocalEscrowAttestor, projectUuidDigest, signLocalAttestation } from "@/lib/escrow/attestation";
import { buildInitializeEscrowInstruction, decodeEscrowConfigAccount, deriveEscrowConfigAddress, deriveProjectEscrowAddress, ESCROW_PROGRAM_ID } from "@/lib/escrow/chain";
import { deriveMilestoneAllocations } from "@/lib/escrow/amounts";
import { resolveEscrowIdentity } from "@/lib/escrow/server/identity";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function localUrl(value: string | undefined): boolean {
  if (!value) return false;
  try { return ["127.0.0.1", "localhost", "::1"].includes(new URL(value).hostname); } catch { return false; }
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === request.nextUrl.origin; } catch { return false; }
}

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production" || !localUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) || !localUrl(process.env.PROOFFLOW_ESCROW_RPC_URL)) {
    return NextResponse.json({ error: "Local escrow initialization is unavailable." }, { status: 404 });
  }
  if (!sameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }
  const parsed = await readBoundedJson(request, 1024);
  if (!parsed.ok) return NextResponse.json({ error: parsed.tooLarge ? "Request body exceeds the 1024-byte limit." : "Malformed JSON request body." }, { status: parsed.tooLarge ? 413 : 400 });
  const body = parsed.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 1 ||
      typeof (body as { projectId?: unknown }).projectId !== "string" || !UUID_PATTERN.test((body as { projectId: string }).projectId)) {
    return NextResponse.json({ error: "Request body must contain only a valid projectId." }, { status: 400 });
  }
  const projectId = (body as { projectId: string }).projectId;

  let failureStage = "identity";
  try {
    const identity = await resolveEscrowIdentity(projectId, "client");
    failureStage = "project escrow data";
    if (identity.projectStatus !== "in_progress") return NextResponse.json({ error: "Project is not eligible for escrow." }, { status: 409 });
    const admin = createAdminClient();
    const [existingResult, milestonesResult] = await Promise.all([
      admin.from("project_escrows").select("id,escrow_address,lifecycle_status").eq("project_id", projectId).maybeSingle(),
      admin.from("project_milestones").select("id,amount::text,sequence_number").eq("project_id", projectId).order("sequence_number", { ascending: true }),
    ]);
    if (existingResult.error || milestonesResult.error) return NextResponse.json({ error: "Project escrow data could not be verified." }, { status: 503 });
    if (existingResult.data) return NextResponse.json({ error: "An escrow is already recorded for this project.", escrowAddress: existingResult.data.escrow_address, state: existingResult.data.lifecycle_status }, { status: 409 });
    failureStage = "milestone allocation and address derivation";
    const allocations = deriveMilestoneAllocations(milestonesResult.data ?? []);

    const projectDigest = projectUuidDigest(projectId);
    const [escrowAddress, configAddress] = [deriveProjectEscrowAddress(projectDigest)[0], deriveEscrowConfigAddress()[0]];
    failureStage = "local validator RPC";
    const connection = new Connection(process.env.PROOFFLOW_ESCROW_RPC_URL!, "confirmed");
    const [existingChainEscrow, configAccount, slot, latestBlockhash] = await Promise.all([
      connection.getAccountInfo(escrowAddress, "confirmed"), connection.getAccountInfo(configAddress, "confirmed"),
      connection.getSlot("confirmed"), connection.getLatestBlockhash("confirmed"),
    ]);
    failureStage = "validator account validation";
    if (existingChainEscrow) return NextResponse.json({ error: "The project escrow PDA is already initialized on the local chain." }, { status: 409 });
    if (!configAccount || !configAccount.owner.equals(ESCROW_PROGRAM_ID)) return NextResponse.json({ error: "The local escrow program is not configured." }, { status: 503 });
    failureStage = "local program config decoding";
    const config = decodeEscrowConfigAccount(configAccount.data);
    failureStage = "attestation and transaction construction";
    const attestor = loadLocalEscrowAttestor();
    const client = new PublicKey(identity.client.walletAddress);
    const freelancer = new PublicKey(identity.freelancer.walletAddress);
    if (!config.trustedReleaseAuthority.equals(attestor.publicKey) || client.equals(attestor.publicKey) || freelancer.equals(attestor.publicKey)) {
      return NextResponse.json({ error: "The local program authority does not match the configured test attestor." }, { status: 409 });
    }
    const nonce = createEscrowNonce();
    const expiresAtSlot = BigInt(slot) + BigInt(100);
    const milestoneAmounts = allocations.milestones.map(item => item.allocatedLamports);
    const message = buildInitializationAuthorizationMessage({
      escrow: escrowAddress, projectId: projectDigest, client, freelancer,
      releaseAuthority: attestor.publicKey, milestoneAmounts, nonce, expiresAtSlot,
    });
    const attestationInstruction = buildEd25519AttestationInstruction(attestor.publicKey, message, signLocalAttestation(message, attestor));
    const initializeInstruction = buildInitializeEscrowInstruction({
      client, freelancer, projectId: projectDigest, milestoneAmounts, nonce, expiresAtSlot,
    });
    const transaction = new Transaction({ feePayer: client, recentBlockhash: latestBlockhash.blockhash }).add(attestationInstruction, initializeInstruction);
    return NextResponse.json({
      projectId, escrowAddress: escrowAddress.toBase58(), totalLamports: allocations.totalAllocatedLamports.toString(),
      milestones: allocations.milestones.map(item => ({ milestoneId: item.id, index: item.onchainIndex, amountLamports: item.allocatedLamports.toString() })),
      expiresAtSlot: expiresAtSlot.toString(), lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
      serializedTransaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
      notice: "Local test initialization only. Review and sign with the recorded Client wallet; no transaction has been submitted.",
    });
  } catch (error) {
    console.error("[ProofFlow] Escrow initialization failed:", { stage: failureStage, errorName: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Escrow initialization could not be authorized for this local project." }, { status: 403 });
  }
}
