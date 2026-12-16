import { NextRequest, NextResponse } from "next/server";
import { projectUuidDigest } from "@/lib/escrow/attestation";
import { Connection } from "@solana/web3.js";
import { classifySignatureStatus, decodeEscrowAccount, deriveProjectEscrowAddress, ESCROW_PROGRAM_ID, reconcileEscrowSnapshot } from "@/lib/escrow/chain";
import { readBoundedJson } from "@/lib/http/bounded-json";
import { resolveEscrowIdentity } from "@/lib/escrow/server/identity";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const local = (value?: string) => { try { return Boolean(value) && ["127.0.0.1", "localhost", "::1"].includes(new URL(value!).hostname); } catch { return false; } };

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production" || !local(process.env.NEXT_PUBLIC_SUPABASE_URL) || !local(process.env.PROOFFLOW_ESCROW_RPC_URL)) return NextResponse.json({ error: "Local escrow status is unavailable." }, { status: 404 });
  try { if (!request.headers.get("origin") || new URL(request.headers.get("origin")!).origin !== request.nextUrl.origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 }); } catch { return NextResponse.json({ error: "Invalid request origin." }, { status: 403 }); }
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  const parsed = await readBoundedJson(request, 1024);
  if (!parsed.ok || typeof parsed.body !== "object" || parsed.body === null || Array.isArray(parsed.body) || Object.keys(parsed.body).length !== 1 ||
      typeof (parsed.body as { projectId?: unknown }).projectId !== "string" || !UUID_PATTERN.test((parsed.body as { projectId: string }).projectId)) return NextResponse.json({ error: "Request must contain a valid projectId." }, { status: 400 });
  const projectId = (parsed.body as { projectId: string }).projectId;
  try {
    const identity = await resolveEscrowIdentity(projectId, "client");
    const admin = createAdminClient();
    const { data: escrow, error } = await admin.from("project_escrows").select("id,program_id,escrow_address,lifecycle_status,total_allocated_lamports,total_deposited_lamports,total_released_lamports,created_at,updated_at").eq("project_id", projectId).maybeSingle();
    if (error) return NextResponse.json({ error: "Escrow status could not be loaded." }, { status: 503 });
    if (!escrow) return NextResponse.json({ state: "not_created", clientWallet: identity.client.walletAddress, escrow: null, milestones: [], transactions: [] });
    const digest = projectUuidDigest(projectId);
    const [address] = deriveProjectEscrowAddress(digest);
    if (escrow.program_id !== ESCROW_PROGRAM_ID.toBase58() || escrow.escrow_address !== address.toBase58()) {
      return NextResponse.json({ error: "Escrow address does not match this project." }, { status: 409 });
    }
    const [milestonesResult, transactionsResult] = await Promise.all([
      admin.from("project_escrow_milestones").select("onchain_index,allocated_lamports,funded_lamports,released_lamports,payment_status").eq("escrow_id", escrow.id).order("onchain_index", { ascending: true }),
      admin.from("project_escrow_transactions").select("transaction_signature,transaction_type,confirmation_status,created_at,updated_at").eq("escrow_id", escrow.id).order("created_at", { ascending: false }).limit(20),
    ]);
    if (milestonesResult.error || transactionsResult.error || !milestonesResult.data || !transactionsResult.data) return NextResponse.json({ error: "Escrow activity could not be loaded." }, { status: 503 });
    const connection = new Connection(process.env.PROOFFLOW_ESCROW_RPC_URL!, "finalized");
    const [account, statuses] = await Promise.all([
      connection.getAccountInfo(address, "finalized"),
      connection.getSignatureStatuses(transactionsResult.data.map(row => row.transaction_signature), { searchTransactionHistory: true }),
    ]);
    if (!account || !account.owner.equals(ESCROW_PROGRAM_ID)) return NextResponse.json({ error: "Finalized local escrow account is unavailable." }, { status: 503 });
    const chain = decodeEscrowAccount(account.data);
    if (!Buffer.from(chain.projectId).equals(Buffer.from(digest))) {
      return NextResponse.json({ error: "Finalized account does not match this project." }, { status: 409 });
    }
    const mismatches = reconcileEscrowSnapshot(chain, { clientWallet: identity.client.walletAddress, freelancerWallet: identity.freelancer.walletAddress,
      totalAllocatedLamports: BigInt(String(escrow.total_allocated_lamports)), totalDepositedLamports: BigInt(String(escrow.total_deposited_lamports)),
      totalReleasedLamports: BigInt(String(escrow.total_released_lamports)), milestoneAllocations: milestonesResult.data.map(row => BigInt(String(row.allocated_lamports))) });
    return NextResponse.json({ state: mismatches.length ? "inconsistent" : "finalized", clientWallet: identity.client.walletAddress, mismatches,
      escrow: { address: escrow.escrow_address, lifecycleStatus: escrow.lifecycle_status, chainStatus: chain.status,
        totalAllocatedLamports: chain.totalAmount.toString(), totalDepositedLamports: chain.depositedAmount.toString(), totalReleasedLamports: chain.releasedAmount.toString(), observedAt: new Date().toISOString() },
      milestones: milestonesResult.data.map((row, index) => ({ index, allocatedLamports: String(row.allocated_lamports), fundedLamports: String(row.funded_lamports), releasedLamports: String(row.released_lamports), status: row.payment_status })),
      transactions: transactionsResult.data.map((row, index) => ({ signature: row.transaction_signature, type: row.transaction_type, databaseState: row.confirmation_status,
        chainState: classifySignatureStatus(statuses.value[index] ?? null), updatedAt: row.updated_at })) });
  } catch { return NextResponse.json({ error: "Escrow status is unavailable for the authenticated project." }, { status: 403 }); }
}
