import { createClient } from "@/lib/supabase/server";
import { summarizeFinalizedReceipts, summarizeLegacyFinalizedTransactions, type FinanceRole, type FinanceSummary, type FinalizedReceipt, type LegacyFinalizedTransaction } from "./dashboard-finance-core.ts";

export { formatLamports, summarizeFinalizedReceipts } from "./dashboard-finance-core.ts";
export type { FinanceRole, FinanceSummary, FinalizedReceipt, ReceiptEvent } from "./dashboard-finance-core.ts";

export async function loadParticipantFinance(role: FinanceRole): Promise<{ data: FinanceSummary | null; error: string | null }> {
  const supabase = await createClient();
  if (!supabase) return { data: null, error: "Verified local receipt data is unavailable." };
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { data: null, error: "Sign in to view finalized escrow receipts." };

  const participantColumn = role === "client" ? "client_id" : "freelancer_id";
  const rows: FinalizedReceipt[] = [];
  const pageSize = 1000;
  let complete = false;
  for (let page = 0; page <= 50; page += 1) {
    const { data, error } = await supabase.from("lifecycle_receipts")
      .select("project_id,client_id,freelancer_id,revision,signature,finalized_slot,indexed_at,operation,total,deposited,released,refunded,settled_client,settled_freelancer,rent_returned,project:projects(title)")
      .eq(participantColumn, user.id)
      .order("project_id", { ascending: true })
      .order("revision", { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize - 1);
    if (error) return { data: null, error: "Finalized escrow receipts could not be loaded." };
    if (page === 50 && (data?.length ?? 0) > 0) return { data: null, error: "Receipt history exceeds the safe dashboard limit. Use the project-specific history view." };
    rows.push(...((data ?? []) as unknown as FinalizedReceipt[]));
    if ((data?.length ?? 0) < pageSize) {
      complete = true;
      break;
    }
  }
  if (!complete) return { data: null, error: "Receipt history exceeds the safe dashboard limit. Use the project-specific history view." };
  try {
    const receiptProjects = new Set(rows.map(row => row.project_id));
    const escrowProjectIds: string[] = [];
    let escrowListComplete = false;
    for (let page = 0; page <= 50; page += 1) {
      const { data, error } = await supabase.from("project_escrows")
        .select("project_id").eq(participantColumn, user.id)
        .order("project_id", { ascending: true })
        .range(page * pageSize, (page + 1) * pageSize - 1);
      if (error) return { data: null, error: "Finalized escrow transactions could not be loaded." };
      if (page === 50 && (data?.length ?? 0) > 0) return { data: null, error: "Transaction history exceeds the safe dashboard limit." };
      escrowProjectIds.push(...(data ?? []).map(row => row.project_id));
      if ((data?.length ?? 0) < pageSize) { escrowListComplete = true; break; }
    }
    if (!escrowListComplete) return { data: null, error: "Transaction history exceeds the safe dashboard limit." };
    const legacyProjectIds = escrowProjectIds.filter(id => !receiptProjects.has(id));
    const legacyRows: LegacyFinalizedTransaction[] = [];
    if (legacyProjectIds.length) {
      let legacyComplete = false;
      for (let page = 0; page <= 50; page += 1) {
        const { data, error } = await supabase.from("project_escrow_transactions")
          .select("project_id,transaction_signature,transaction_type,amount_lamports,finalized_at,project:projects(title)")
          .in("project_id", legacyProjectIds)
          .eq("confirmation_status", "finalized")
          .order("finalized_at", { ascending: false })
          .order("transaction_signature", { ascending: true })
          .range(page * pageSize, (page + 1) * pageSize - 1);
        if (error) return { data: null, error: "Finalized escrow transactions could not be loaded." };
        if (page === 50 && (data?.length ?? 0) > 0) return { data: null, error: "Transaction history exceeds the safe dashboard limit." };
        legacyRows.push(...((data ?? []) as unknown as LegacyFinalizedTransaction[]));
        if ((data?.length ?? 0) < pageSize) { legacyComplete = true; break; }
      }
      if (!legacyComplete) return { data: null, error: "Transaction history exceeds the safe dashboard limit." };
    }
    const summary = summarizeFinalizedReceipts(rows, role);
    const legacy = summarizeLegacyFinalizedTransactions(legacyRows, role);
    return { data: {
      deposited: summary.deposited + legacy.deposited,
      held: summary.held + legacy.held,
      released: summary.released + legacy.released,
      refunded: summary.refunded + legacy.refunded,
      paidToFreelancers: summary.paidToFreelancers + legacy.paidToFreelancers,
      received: summary.received + legacy.received,
      receiptCount: summary.receiptCount + legacy.receiptCount,
      events: [...summary.events, ...legacy.events].sort((left, right) => right.sortAt - left.sortAt).slice(0, 10),
    }, error: null };
  } catch {
    return { data: null, error: "Finalized escrow accounting did not pass its display check." };
  }
}
