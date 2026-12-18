import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { readBoundedJson } from "@/lib/http/bounded-json";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { deriveMilestoneAllocations } from "@/lib/escrow/amounts";
import { loadLocalEscrowAttestor, projectUuidDigest } from "@/lib/escrow/attestation";
import { ESCROW_PROGRAM_ID } from "@/lib/escrow/chain";
import { addresses, councilAddress, decodeAgreement, decodeCouncil, discriminator, hash, instructions, settlementCommitment } from "@/lib/escrow/lifecycle";
import { availableActions } from "@/lib/escrow/lifecycle-options";
import { verifyReceipt } from "@/lib/escrow/lifecycle-verification";
import { validateEscrowIdentity } from "@/lib/escrow/server/identity-validation";
import { decodeBase58 } from "@/lib/escrow/transaction-verification";

export const runtime = "nodejs";
const endpoint = process.env.PROOFFLOW_ESCROW_RPC_URL ?? "";
const localHttp = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" && ["localhost","127.0.0.1","::1"].includes(url.hostname) &&
      !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  } catch { return false; }
};
const error = (status: number, message = "Local agreement could not be verified.") =>
  NextResponse.json({ error: message }, { status });
const limits = new Map<string,number[]>();

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production" || !localHttp(endpoint) ||
      process.env.NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL !== endpoint ||
      !localHttp(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) return error(404);
  if (request.headers.get("origin") !== request.nextUrl.origin ||
      !["localhost","127.0.0.1"].includes(request.nextUrl.hostname)) return error(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return error(415);
  const parsed = await readBoundedJson(request,1024);
  if (!parsed.ok) return error(parsed.tooLarge ? 413 : 400);
  const body = parsed.body as Record<string,unknown>;
  if (!body || typeof body.projectId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.projectId)) return error(400);
  const { projectId, signature } = body;
  const fields = signature !== undefined ? ["projectId","signature"] :
    body.action === "offerSettlement" || body.action === "confirmSettlement" ?
      ["projectId","action","index","revision","settlementClientAmount","settlementFreelancerAmount"] :
    body.action !== undefined ? ["projectId","action","index","revision","commitment"] : ["projectId"];
  if (Object.keys(body).some(k => !fields.includes(k)) || signature !== undefined &&
      (typeof signature !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature) ||
       decodeBase58(signature).length !== 64)) return error(400);
  try {
    const session = await createClient();
    const user = (await session?.auth.getUser())?.data.user;
    if (!user) return error(401);
    const recent = (limits.get(user.id) ?? []).filter(t => Date.now()-t < 60000);
    if (recent.length >= 90) return error(429);
    if (limits.size > 1000) for (const [id,times] of limits) if (times.at(-1)! < Date.now()-60000) limits.delete(id);
    limits.set(user.id,[...recent,Date.now()]);
    const db = createAdminClient();
    const rpc = new Connection(endpoint,"finalized");
    const project = projectUuidDigest(projectId);
    const { agreement, vault } = addresses(project);
    const [p,m,account] = await Promise.all([
      db.from("projects").select("id,client_id,status,deadline").eq("id",projectId).single(),
      db.from("project_memberships").select("id,client_id,freelancer_id,project_id,status")
        .eq("project_id",projectId).eq("status","active").single(),
      rpc.getMultipleAccountsInfoAndContext([councilAddress,agreement,vault],"finalized"),
    ]);
    const [config,record,treasury] = account.value;
    if (!p.data || !m.data || !config?.owner.equals(ESCROW_PROGRAM_ID)) return error(403);
    const panel = decodeCouncil(config.data);
    const ids = [m.data.client_id,m.data.freelancer_id];
    const [profiles,wallets] = await Promise.all([
      db.from("profiles").select("id,role,role_confirmed").in("id", [...ids,user.id]),
      db.from("user_wallets").select("user_id,wallet_address,verified_at,network").in("user_id",[...ids,user.id]),
    ]);
    const profile = profiles.data?.find(row => row.id === user.id);
    const own = wallets.data?.filter(w => w.user_id === user.id);
    if (!profile?.role_confirmed || !own || own.length !== 1 || !own[0].verified_at ||
        own[0].network !== "devnet" || !wallets.data || !profiles.data) return error(403);
    const actor = new PublicKey(own[0].wallet_address);
    const participant = ids.includes(user.id);
    const arbiter = panel.arbiters.some(k => k.equals(actor));
    if (participant === arbiter) return error(403);
    const state = record && decodeAgreement(record.data);
    if (arbiter && !state?.items.some(i => ["disputed","proposed","appealed","unresolved","released","refunded"].includes(i.phase)
        && i.claim.some(Boolean))) return error(403);
    // Verify both recorded participants even for a panel request. Panel access is checked separately.
    const candidates = profiles.data.filter(row => ids.includes(row.id));
    const subject = participant ? user.id : ids[0];
    const identity = validateEscrowIdentity({ authenticatedUserId:subject, expectedActorRole:subject === ids[0] ? "client" : "freelancer",
      profile:candidates.find(row => row.id === subject) ?? null, participantProfiles:candidates,
      project:p.data, activeMemberships:[m.data], wallets:wallets.data.filter(w => ids.includes(w.user_id)) });
    const client = new PublicKey(identity.client.walletAddress), freelancer = new PublicKey(identity.freelancer.walletAddress);
    const [schedule,legacy,receipt] = await Promise.all([
      db.from("project_milestones").select("id,amount::text,sequence_number,status,approved_by").eq("project_id",projectId)
        .order("sequence_number"),
      db.from("project_escrows").select("id").eq("project_id",projectId).maybeSingle(),
      db.from("lifecycle_receipts").select("revision,signature,operation").eq("project_id",projectId)
        .order("revision",{ascending:false}).limit(1).maybeSingle(),
    ]);
    if (!schedule.data || legacy.error || legacy.data || receipt.error) return error(409);
    const amounts = deriveMilestoneAllocations(schedule.data).milestones.map(m => m.allocatedLamports);
    const deadline = BigInt(Date.parse(p.data.deadline + "T00:00:00Z") / 1000 + 86400);
    const zero = BigInt(0);
    const revision = state?.revision ?? zero;
    const indexed = BigInt(receipt.data?.revision ?? 0);
    if (indexed > revision || (state && (!record?.owner.equals(ESCROW_PROGRAM_ID) ||
        !state.project.equals(project) || !state.client.equals(client) || !state.freelancer.equals(freelancer) ||
        state.deadline !== deadline || state.items.length !== amounts.length ||
        state.items.some((i,n) => i.amount !== amounts[n]))) ||
        (state && !state.closed ? !treasury?.owner.equals(ESCROW_PROGRAM_ID) ||
        !treasury.data.equals(discriminator("account:PrincipalVault")) || !Number.isSafeInteger(treasury.lamports)
        : !!treasury)) return error(409);
    const surplus = state && !state.closed ? BigInt(treasury!.lamports) - state.reserve - state.outstanding : zero;
    if (surplus < zero) return error(409);
    if (typeof signature === "string") {
      const result = (await rpc.getSignatureStatuses([signature],{searchTransactionHistory:true})).value[0];
      if (result?.err) return error(409,"Transaction rejected. Refresh finalized state.");
      if (result?.confirmationStatus !== "finalized" || account.context.slot < result.slot)
        return error(202,"Awaiting finality");
      if (!state) return error(409);
      const tx = await rpc.getTransaction(signature,{commitment:"finalized",maxSupportedTransactionVersion:0});
      if (!tx) return error(409);
      const operation = verifyReceipt(tx,signature,result.slot,state,panel);
      const { error:writeError } = await db.rpc("index_local_lifecycle",{
        p_project:projectId,p_revision:String(revision),p_signature:signature,p_slot:result.slot,p_operation:operation,
        p_rent:String(state.reserve),p_items:state.items.map(i => ({
          amount:String(i.amount),deposited:String(i.deposited),phase:i.phase,
          ...((i.settlementOffered || i.phase === "settled") ? {
            settlementOffered:true,
            settlementClientAmount:String(i.settlementClientAmount),
            settlementFreelancerAmount:String(i.settlementFreelancerAmount),
          } : {}),
        })),
      });
      if (writeError) return error(409,"Finalized receipt conflicts with the local ledger. Review required.");
      return NextResponse.json({ indexed:String(revision) });
    }
    const now = BigInt((await rpc.getBlockTime(account.context.slot)) ?? (() => { throw new Error(); })());
    const options = indexed === revision ? availableActions(state,panel,actor,client,deadline,now,
      schedule.data.map(m => m.status === "approved" && m.approved_by === ids[0]),surplus) : [];
    if (body.action === undefined) {
      const missing = indexed !== revision;
      const candidate = missing ? (await rpc.getSignaturesForAddress(agreement,{limit:10},"finalized")).find(s => !s.err)?.signature : null;
      return NextResponse.json({ role:arbiter ? "arbiter" : identity.actorRole, wallet:actor.toBase58(), options,
        revision:String(revision),missing,candidate,last:receipt.data?.operation,deadline:String(deadline),expired:now >= deadline,
        suspended:panel.suspended,closed:state?.closed,accepted:state?.accepted,surplus:String(surplus),
        reserve:String(state?.reserve ?? zero),released:String(state?.released ?? zero),refunded:String(state?.refunded ?? zero),
        settledClient:String(state?.settledClient ?? zero),settledFreelancer:String(state?.settledFreelancer ?? zero),
        outstanding:String(state?.outstanding ?? zero),proposed:!!state && !state.cancellation.equals(PublicKey.default),
        items:amounts.map((amount,index) => {
          const item = state?.items[index];
          return { index,amount:String(amount),deposited:String(item?.deposited ?? zero),phase:item?.phase ?? "pending",
            until:String(item?.until ?? zero),award:item?.award,votes:item?.votes.filter(Boolean).length,
            opener:item?.opener.toBase58(),settlementOffered:item?.settlementOffered ?? false,
            settlementClientAmount:String(item?.settlementClientAmount ?? zero),
            settlementFreelancerAmount:String(item?.settlementFreelancerAmount ?? zero),
            claim:item?.claim.some(Boolean) ? item.claim.toString("hex") : null,
            response:item?.response.some(Boolean) ? item.response.toString("hex") : null };
        }).filter(i => !arbiter || i.claim) });
    }
    const choice = options.find(o => o.action === body.action && o.index === body.index);
    if (!choice || body.revision !== String(revision)) return error(409,"Action unavailable. Refresh the agreement.");
    let commitment: Uint8Array = Buffer.alloc(32);
    let settlementClientAmount: bigint | undefined, settlementFreelancerAmount: bigint | undefined;
    if (choice.action === "offerSettlement" || choice.action === "confirmSettlement") {
      const parse = (value: unknown) => typeof value === "string" && /^(0|[1-9][0-9]{0,19})$/.test(value) ? BigInt(value) : null;
      const clientShare = parse(body.settlementClientAmount), freelancerShare = parse(body.settlementFreelancerAmount);
      const item = state?.items[choice.index];
      if (clientShare === null || freelancerShare === null || clientShare === undefined || freelancerShare === undefined || !item ||
          clientShare > BigInt("18446744073709551615") || freelancerShare > BigInt("18446744073709551615") ||
          clientShare + freelancerShare !== item.deposited ||
          (choice.action === "confirmSettlement" &&
            (clientShare !== item.settlementClientAmount || freelancerShare !== item.settlementFreelancerAmount))) return error(400);
      settlementClientAmount = clientShare;
      settlementFreelancerAmount = freelancerShare;
      commitment = settlementCommitment(project,client,freelancer,choice.index,clientShare,freelancerShare);
    }
    if (choice.evidence) {
      if (typeof body.commitment !== "string" || !/^[a-f0-9]{64}$/.test(body.commitment)) return error(400);
      commitment = Buffer.from(body.commitment,"hex");
    }
    if (choice.action === "release") {
      const milestone = schedule.data[choice.index];
      const { data } = await db.from("milestone_submissions").select("id,version_number,status,reviewed_by,freelancer_id")
        .eq("project_id",projectId).eq("milestone_id",milestone.id).order("version_number",{ascending:false}).limit(1).single();
      if (!data || data.status !== "approved" || data.reviewed_by !== ids[0] || data.freelancer_id !== ids[1]) return error(409);
      commitment = hash(Buffer.from([projectId,milestone.id,data.id,data.version_number].join("/")));
    }
    const attestor = ["open","release"].includes(choice.action) ? loadLocalEscrowAttestor() : undefined;
    if (attestor && !attestor.publicKey.equals(panel.signer)) return error(409);
    const info = await rpc.getLatestBlockhash("confirmed");
    const common = { project,actor,client,freelancer,attestor,epoch:panel.epoch,validUntil:BigInt(await rpc.getSlot("confirmed")+110) };
    const ix = choice.action === "open" ? instructions({...common,action:"open",deadline,amounts}) :
      instructions({...common,action:choice.action,revision,index:choice.index,amount:BigInt(choice.amount),commitment,
        settlementClientAmount,settlementFreelancerAmount});
    const tx = new Transaction({...info,feePayer:actor}).add(...ix);
    return NextResponse.json({ serializedTransaction:tx.serialize({requireAllSignatures:false}).toString("base64"),
      lastValidBlockHeight:info.lastValidBlockHeight });
  } catch {
    return error(409);
  }
}
