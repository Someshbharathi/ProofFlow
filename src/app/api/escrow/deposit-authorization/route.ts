import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { readBoundedJson } from "@/lib/http/bounded-json";
import { buildDepositEscrowInstruction, decodeEscrowAccount, deriveProjectEscrowAddress, ESCROW_PROGRAM_ID, reconcileEscrowSnapshot } from "@/lib/escrow/chain";
import { projectUuidDigest } from "@/lib/escrow/attestation";
import { resolveEscrowIdentity } from "@/lib/escrow/server/identity";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LAMPORTS_PATTERN = /^[1-9][0-9]{0,19}$/;

function isLocal(value: string | undefined): boolean {
  try { return Boolean(value) && ["127.0.0.1", "localhost", "::1"].includes(new URL(value!).hostname); } catch { return false; }
}

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production" || !isLocal(process.env.NEXT_PUBLIC_SUPABASE_URL) || !isLocal(process.env.PROOFFLOW_ESCROW_RPC_URL)) {
    return NextResponse.json({ error: "Local escrow authorization is unavailable." }, { status: 404 });
  }
  try { if (!request.headers.get("origin") || new URL(request.headers.get("origin")!).origin !== request.nextUrl.origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 }); } catch { return NextResponse.json({ error: "Invalid request origin." }, { status: 403 }); }
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  const parsed = await readBoundedJson(request, 1024);
  if (!parsed.ok) return NextResponse.json({ error: "Invalid request body." }, { status: parsed.tooLarge ? 413 : 400 });
  const body = parsed.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 2 ||
      typeof (body as { projectId?: unknown }).projectId !== "string" || !UUID_PATTERN.test((body as { projectId: string }).projectId) ||
      typeof (body as { amountLamports?: unknown }).amountLamports !== "string" || !LAMPORTS_PATTERN.test((body as { amountLamports: string }).amountLamports)) {
    return NextResponse.json({ error: "Request must contain projectId and a positive integer amountLamports." }, { status: 400 });
  }
  const { projectId, amountLamports } = body as { projectId: string; amountLamports: string };
  try {
    const identity = await resolveEscrowIdentity(projectId, "client");
    const admin = createAdminClient();
    const { data: escrow, error } = await admin.from("project_escrows")
      .select("id,project_id,client_id,freelancer_id,client_wallet_address,freelancer_wallet_address,program_id,escrow_address,lifecycle_status,total_allocated_lamports,total_deposited_lamports,total_released_lamports")
      .eq("project_id", projectId).maybeSingle();
    if (error || !escrow) return NextResponse.json({ error: "Initialized escrow was not found." }, { status: 404 });
    const amount = BigInt(amountLamports);
    const allocated = BigInt(String(escrow.total_allocated_lamports));
    const deposited = BigInt(String(escrow.total_deposited_lamports));
    if (identity.projectStatus !== "in_progress" || escrow.client_id !== identity.client.userId || escrow.freelancer_id !== identity.freelancer.userId ||
        escrow.client_wallet_address !== identity.client.walletAddress || escrow.freelancer_wallet_address !== identity.freelancer.walletAddress ||
        escrow.program_id !== ESCROW_PROGRAM_ID.toBase58() || !["initialized", "partially_funded"].includes(escrow.lifecycle_status) ||
        amount > allocated - deposited) return NextResponse.json({ error: "Escrow identity, lifecycle, or remaining allocation is not eligible for this deposit." }, { status: 409 });
    const connection = new Connection(process.env.PROOFFLOW_ESCROW_RPC_URL!, "confirmed");
    const escrowAddress = new PublicKey(escrow.escrow_address);
    const [account, slot, blockhash] = await Promise.all([connection.getAccountInfo(escrowAddress, "confirmed"), connection.getSlot("confirmed"), connection.getLatestBlockhash("confirmed")]);
    if (!account || !account.owner.equals(ESCROW_PROGRAM_ID)) return NextResponse.json({ error: "Local escrow account is unavailable." }, { status: 503 });
    const chain = decodeEscrowAccount(account.data);
    if (!chain.client.equals(new PublicKey(identity.client.walletAddress)) || !chain.freelancer.equals(new PublicKey(identity.freelancer.walletAddress)) ||
        chain.totalAmount !== allocated || chain.depositedAmount !== deposited || chain.status === "complete" ||
        !deriveProjectEscrowAddress(projectUuidDigest(projectId))[0].equals(escrowAddress)) return NextResponse.json({ error: "Database and local chain escrow state do not match." }, { status: 409 });
    const { data: milestones, error: milestonesError } = await admin.from("project_escrow_milestones").select("allocated_lamports").eq("escrow_id", escrow.id).order("onchain_index", { ascending: true });
    if (milestonesError || !milestones) return NextResponse.json({ error: "Escrow allocations could not be verified." }, { status: 503 });
    const mismatches = reconcileEscrowSnapshot(chain, { clientWallet: identity.client.walletAddress, freelancerWallet: identity.freelancer.walletAddress,
      totalAllocatedLamports: allocated, totalDepositedLamports: deposited, totalReleasedLamports: BigInt(String(escrow.total_released_lamports)),
      milestoneAllocations: milestones.map(item => BigInt(String(item.allocated_lamports))) });
    if (mismatches.length) return NextResponse.json({ error: "Database and local chain escrow state do not match." }, { status: 409 });
    const transaction = new Transaction({ feePayer: new PublicKey(identity.client.walletAddress), recentBlockhash: blockhash.blockhash })
      .add(buildDepositEscrowInstruction({ client: new PublicKey(identity.client.walletAddress), escrow: escrowAddress, amountLamports: amount }));
    return NextResponse.json({ projectId, escrowAddress: escrowAddress.toBase58(), amountLamports: amount.toString(), slot,
      lastValidBlockHeight: blockhash.lastValidBlockHeight,
      serializedTransaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
      notice: "Local test authorization only. Review and sign with the recorded Client wallet; this server did not submit the transaction." });
  } catch {
    return NextResponse.json({ error: "Deposit authorization could not be created for this local project." }, { status: 403 });
  }
}
