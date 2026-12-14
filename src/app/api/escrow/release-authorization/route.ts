import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { readBoundedJson } from "@/lib/http/bounded-json";
import { buildEd25519AttestationInstruction, buildReleaseAuthorizationMessage, createEscrowNonce, loadLocalEscrowAttestor, projectUuidDigest, signLocalAttestation } from "@/lib/escrow/attestation";
import { decodeEscrowAccount, decodeEscrowConfigAccount, deriveEscrowConfigAddress, deriveProjectEscrowAddress, ESCROW_PROGRAM_ID, buildReleaseMilestoneInstruction, reconcileEscrowSnapshot } from "@/lib/escrow/chain";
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
    return NextResponse.json({ error: "Local escrow authorization is unavailable." }, { status: 404 });
  }
  if (!sameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }
  const parsed = await readBoundedJson(request, 1024);
  if (!parsed.ok) return NextResponse.json({ error: parsed.tooLarge ? "Request body exceeds the 1024-byte limit." : "Malformed JSON request body." }, { status: parsed.tooLarge ? 413 : 400 });
  const body = parsed.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 2 ||
      typeof (body as { projectId?: unknown }).projectId !== "string" || !UUID_PATTERN.test((body as { projectId: string }).projectId) ||
      !Number.isInteger((body as { milestoneIndex?: unknown }).milestoneIndex) ||
      (body as { milestoneIndex: number }).milestoneIndex < 0 || (body as { milestoneIndex: number }).milestoneIndex > 31) {
    return NextResponse.json({ error: "Request must contain a projectId and milestoneIndex." }, { status: 400 });
  }
  const { projectId, milestoneIndex } = body as { projectId: string; milestoneIndex: number };

  try {
    const identity = await resolveEscrowIdentity(projectId, "client");
    if (identity.projectStatus !== "in_progress") return NextResponse.json({ error: "Project is not eligible for escrow actions." }, { status: 409 });

    const admin = createAdminClient();
    const [escrowResult, milestoneResult] = await Promise.all([
      admin.from("project_escrows").select("id,project_id,client_id,freelancer_id,client_wallet_address,freelancer_wallet_address,program_id,escrow_address,lifecycle_status,total_allocated_lamports,total_deposited_lamports,total_released_lamports").eq("project_id", projectId).maybeSingle(),
      admin.from("project_milestones").select("id,status").eq("project_id", projectId).order("sequence_number", { ascending: true }).range(milestoneIndex, milestoneIndex).maybeSingle(),
    ]);
    const escrow = escrowResult.data;
    const sourceMilestone = milestoneResult.data;
    if (escrowResult.error || milestoneResult.error || !escrow || !sourceMilestone) return NextResponse.json({ error: "Escrow or milestone was not found." }, { status: 404 });
    if (escrow.client_id !== identity.client.userId || escrow.freelancer_id !== identity.freelancer.userId ||
        escrow.client_wallet_address !== identity.client.walletAddress || escrow.freelancer_wallet_address !== identity.freelancer.walletAddress ||
        escrow.program_id !== ESCROW_PROGRAM_ID.toBase58() || !["funded", "partially_released"].includes(escrow.lifecycle_status) || sourceMilestone.status !== "approved") {
      return NextResponse.json({ error: "Escrow identity, funding, or milestone approval is not eligible for release." }, { status: 409 });
    }

    const { data: escrowMilestones, error: escrowMilestonesError } = await admin.from("project_escrow_milestones")
      .select("milestone_id,onchain_index,allocated_lamports,funded_lamports,released_lamports")
      .eq("escrow_id", escrow.id).order("onchain_index", { ascending: true });
    if (escrowMilestonesError || !escrowMilestones || escrowMilestones.length <= milestoneIndex || escrowMilestones[milestoneIndex].milestone_id !== sourceMilestone.id) {
      return NextResponse.json({ error: "Milestone allocation could not be verified." }, { status: 409 });
    }
    const selectedMilestone = escrowMilestones[milestoneIndex];
    const amount = BigInt(String(selectedMilestone.allocated_lamports));
    if (selectedMilestone.onchain_index !== milestoneIndex || BigInt(String(selectedMilestone.funded_lamports)) < amount || BigInt(String(selectedMilestone.released_lamports)) !== BigInt(0)) {
      return NextResponse.json({ error: "Milestone is not fully funded or has already been released." }, { status: 409 });
    }

    const rpcUrl = process.env.PROOFFLOW_ESCROW_RPC_URL!;
    const connection = new Connection(rpcUrl, "confirmed");
    const [escrowAddress, configAddress] = [new PublicKey(escrow.escrow_address), deriveEscrowConfigAddress()[0]];
    const [escrowAccount, configAccount, slot, latestBlockhash] = await Promise.all([
      connection.getAccountInfo(escrowAddress, "confirmed"), connection.getAccountInfo(configAddress, "confirmed"),
      connection.getSlot("confirmed"), connection.getLatestBlockhash("confirmed"),
    ]);
    if (!escrowAccount || !escrowAccount.owner.equals(ESCROW_PROGRAM_ID) || !configAccount || !configAccount.owner.equals(ESCROW_PROGRAM_ID)) {
      return NextResponse.json({ error: "Local escrow program accounts are unavailable." }, { status: 503 });
    }
    const chainEscrow = decodeEscrowAccount(escrowAccount.data);
    const config = decodeEscrowConfigAccount(configAccount.data);
    const attestor = loadLocalEscrowAttestor();
    const client = new PublicKey(identity.client.walletAddress);
    const freelancer = new PublicKey(identity.freelancer.walletAddress);
    const projectDigest = projectUuidDigest(projectId);
    const [derivedEscrow] = deriveProjectEscrowAddress(projectDigest);
    const indexedMismatch = reconcileEscrowSnapshot(chainEscrow, {
      clientWallet: identity.client.walletAddress, freelancerWallet: identity.freelancer.walletAddress,
      totalAllocatedLamports: BigInt(String(escrow.total_allocated_lamports)),
      totalDepositedLamports: BigInt(String(escrow.total_deposited_lamports)),
      totalReleasedLamports: BigInt(String(escrow.total_released_lamports)),
      milestoneAllocations: escrowMilestones.map(item => BigInt(String(item.allocated_lamports))),
    });
    if (!config.trustedReleaseAuthority.equals(attestor.publicKey) || !derivedEscrow.equals(escrowAddress) ||
        !Buffer.from(chainEscrow.projectId).equals(Buffer.from(projectDigest)) || chainEscrow.milestoneCount <= milestoneIndex ||
        chainEscrow.status !== "funded" && chainEscrow.status !== "partially_released" || indexedMismatch.length > 0 ||
        chainEscrow.milestones[milestoneIndex].amount !== amount || chainEscrow.milestones[milestoneIndex].status !== "pending" ||
        chainEscrow.depositedAmount - chainEscrow.releasedAmount < amount) {
      return NextResponse.json({ error: "Local chain state or release authority does not match the approved milestone." }, { status: 409 });
    }

    const nonce = createEscrowNonce();
    const expiresAtSlot = BigInt(slot) + BigInt(100);
    const message = buildReleaseAuthorizationMessage({
      escrow: escrowAddress, projectId: projectDigest, milestoneIndex, amountLamports: amount,
      client, freelancer, releaseAuthority: attestor.publicKey, nonce, expiresAtSlot,
    });
    const attestation = buildEd25519AttestationInstruction(attestor.publicKey, message, signLocalAttestation(message, attestor));
    const release = buildReleaseMilestoneInstruction({ client, freelancer, escrow: escrowAddress, milestoneIndex, amountLamports: amount, nonce, expiresAtSlot });
    const transaction = new Transaction({ feePayer: client, recentBlockhash: latestBlockhash.blockhash }).add(attestation, release);
    const serializedTransaction = transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
    return NextResponse.json({
      projectId, escrowAddress: escrowAddress.toBase58(), milestoneIndex, amountLamports: amount.toString(),
      expiresAtSlot: expiresAtSlot.toString(), lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
      serializedTransaction,
      notice: "Local test authorization only. Review and sign with the recorded Client wallet; this server did not submit the transaction.",
    });
  } catch {
    return NextResponse.json({ error: "Release authorization could not be created for this local project." }, { status: 403 });
  }
}
