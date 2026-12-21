export type FinanceRole = "client" | "freelancer";
export type FinalizedReceipt = {
  project_id: string;
  client_id: string;
  freelancer_id: string;
  revision: number | string;
  signature: string;
  finalized_slot: number | string;
  indexed_at: string;
  operation: string;
  total: number | string;
  deposited: number | string;
  released: number | string;
  refunded: number | string;
  settled_client: number | string;
  settled_freelancer: number | string;
  rent_returned: number | string;
  project?: { title: string } | null;
};

export type ReceiptEvent = {
  id: string;
  title: string;
  project: string;
  date: string;
  amount: string;
  direction: "in" | "out";
  status: "Finalized";
  signature: string;
  sortAt: number;
};

export type LegacyFinalizedTransaction = {
  project_id: string;
  transaction_signature: string;
  transaction_type: "initialization" | "deposit" | "release" | "refund";
  amount_lamports: number | string;
  finalized_at: string;
  project?: { title: string } | null;
};

export type FinanceSummary = {
  deposited: bigint;
  held: bigint;
  released: bigint;
  refunded: bigint;
  paidToFreelancers: bigint;
  received: bigint;
  receiptCount: number;
  events: ReceiptEvent[];
};

function amount(value: number | string): bigint {
  const text = String(value);
  if (!/^\d+$/.test(text)) throw new Error("Invalid finalized receipt amount.");
  return BigInt(text);
}

function revision(value: number | string): bigint {
  const text = String(value);
  if (!/^\d+$/.test(text)) throw new Error("Invalid finalized receipt revision.");
  return BigInt(text);
}

export function formatLamports(value: bigint): string {
  if (value < BigInt(0)) throw new Error("Lamports cannot be negative.");
  const billion = BigInt(1_000_000_000);
  const whole = value / billion;
  const fraction = (value % billion).toString().padStart(9, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function summarizeFinalizedReceipts(rows: FinalizedReceipt[], role: FinanceRole): FinanceSummary {
  const latest = new Map<string, FinalizedReceipt>();
  for (const row of rows) {
    const prior = latest.get(row.project_id);
    if (!prior || revision(row.revision) > revision(prior.revision)) latest.set(row.project_id, row);
  }

  let deposited = BigInt(0);
  let held = BigInt(0);
  let released = BigInt(0);
  let refunded = BigInt(0);
  let paidToFreelancers = BigInt(0);
  let received = BigInt(0);
  for (const row of latest.values()) {
    const rowDeposited = amount(row.deposited);
    const rowReleased = amount(row.released);
    const rowRefunded = amount(row.refunded);
    const clientSettlement = amount(row.settled_client);
    const freelancerSettlement = amount(row.settled_freelancer);
    const rowHeld = rowDeposited - rowReleased - rowRefunded - clientSettlement - freelancerSettlement;
    if (rowHeld < BigInt(0)) throw new Error("Finalized receipt conservation check failed.");
    deposited += rowDeposited;
    held += rowHeld;
    released += rowReleased;
    refunded += rowRefunded;
    paidToFreelancers += rowReleased + freelancerSettlement;
    received += role === "client" ? rowRefunded + clientSettlement : rowReleased + freelancerSettlement;
  }

  const ordered = [...rows].sort((left, right) => {
    const slotDelta = amount(right.finalized_slot) - amount(left.finalized_slot);
    return slotDelta > BigInt(0) ? 1 : slotDelta < BigInt(0) ? -1 : 0;
  });
  const previous = new Map<string, FinalizedReceipt>();
  const events: ReceiptEvent[] = [];
  for (const row of [...ordered].reverse()) {
    const before = previous.get(row.project_id);
    const delta = (current: number | string, old?: number | string) => amount(current) - (old === undefined ? BigInt(0) : amount(old));
    const changes = [
      { title: "Escrow deposit", raw: delta(row.deposited, before?.deposited), direction: "out" as const, show: role === "client" && row.operation === "deposit" },
      { title: "Milestone payment", raw: delta(row.released, before?.released), direction: role === "freelancer" ? "in" as const : "out" as const, show: ["release", "execute"].includes(row.operation) },
      { title: "Client refund", raw: delta(row.refunded, before?.refunded), direction: "in" as const, show: role === "client" && ["confirm", "execute"].includes(row.operation) },
      { title: "Mutual settlement", raw: role === "client" ? delta(row.settled_client, before?.settled_client) : delta(row.settled_freelancer, before?.settled_freelancer), direction: "in" as const, show: row.operation === "confirmSettlement" },
      { title: "Vault rent returned", raw: delta(row.rent_returned, before?.rent_returned), direction: "in" as const, show: role === "client" && row.operation === "close" },
    ];
    for (const change of changes) {
      if (!change.show || change.raw <= BigInt(0)) continue;
      events.push({
        id: `${row.project_id}-${row.revision}-${change.title}`,
        title: change.title,
        project: row.project?.title || "Escrow project",
        date: `Finalized slot ${row.finalized_slot}`,
        amount: `${change.direction === "in" ? "+" : "−"}${formatLamports(change.raw)} SOL`,
        direction: change.direction,
        status: "Finalized",
        signature: row.signature,
        sortAt: new Date(row.indexed_at).getTime() || Number(row.finalized_slot),
      });
    }
    previous.set(row.project_id, row);
  }

  return { deposited, held, released, refunded, paidToFreelancers, received, receiptCount: latest.size, events: events.reverse().slice(0, 10) };
}

export function summarizeLegacyFinalizedTransactions(rows: LegacyFinalizedTransaction[], role: FinanceRole): FinanceSummary {
  let deposited = BigInt(0);
  let released = BigInt(0);
  let refunded = BigInt(0);
  const events: ReceiptEvent[] = [];
  for (const row of rows) {
    if (row.transaction_type === "initialization") continue;
    const value = amount(row.amount_lamports);
    if (row.transaction_type === "deposit") deposited += value;
    if (row.transaction_type === "release") released += value;
    if (row.transaction_type === "refund") refunded += value;
    const visible = role === "client" || row.transaction_type === "release";
    if (!visible) continue;
    const direction = row.transaction_type === "refund" ? "in" as const : role === "freelancer" ? "in" as const : "out" as const;
    const title = row.transaction_type === "deposit" ? "Escrow deposit" : row.transaction_type === "release" ? "Milestone payment" : "Client refund";
    events.push({
      id: `legacy-${row.transaction_signature}`,
      title,
      project: row.project?.title || "Escrow project",
      date: `Finalized ${new Date(row.finalized_at).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })}`,
      amount: `${direction === "in" ? "+" : "−"}${formatLamports(value)} SOL`,
      direction,
      status: "Finalized",
      signature: row.transaction_signature,
      sortAt: new Date(row.finalized_at).getTime(),
    });
  }
  const held = deposited - released - refunded;
  if (held < BigInt(0)) throw new Error("Finalized legacy receipt conservation check failed.");
  return {
    deposited,
    held,
    released,
    refunded,
    paidToFreelancers: released,
    received: role === "client" ? refunded : released,
    receiptCount: new Set(rows.map(row => row.project_id)).size,
    events: events.sort((left, right) => right.sortAt - left.sortAt).slice(0, 10),
  };
}
