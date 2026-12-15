import { AlertCircle, CheckCircle2, Clock3, LoaderCircle, ShieldAlert } from "lucide-react";

export type EscrowViewState = "loading" | "not_created" | "pending" | "confirmed" | "finalized" | "failed" | "unavailable" | "inconsistent";

const display: Record<Exclude<EscrowViewState, "loading">, { title: string; description: string; tone: string; icon: typeof Clock3 }> = {
  not_created: { title: "Escrow not initialized", description: "No escrow account has been confirmed for this project.", tone: "border-white/[.08] bg-white/[.025] text-slate-300", icon: Clock3 },
  pending: { title: "Transaction pending", description: "The chain has not reported a confirmed result yet.", tone: "border-amber-300/15 bg-amber-300/[.05] text-amber-100", icon: Clock3 },
  confirmed: { title: "Transaction confirmed", description: "The network has confirmed this transaction; final settlement status is still pending.", tone: "border-blue-300/15 bg-blue-300/[.05] text-blue-100", icon: CheckCircle2 },
  finalized: { title: "Transaction finalized", description: "The finalized chain state matches the reconciled database accounting.", tone: "border-emerald-300/15 bg-emerald-300/[.05] text-emerald-100", icon: CheckCircle2 },
  failed: { title: "Transaction failed", description: "The chain reported an execution error. No successful settlement is shown.", tone: "border-rose-300/15 bg-rose-300/[.05] text-rose-100", icon: AlertCircle },
  unavailable: { title: "Chain status unavailable", description: "A fresh chain observation could not be obtained. Existing data is not treated as settled.", tone: "border-amber-300/15 bg-amber-300/[.05] text-amber-100", icon: AlertCircle },
  inconsistent: { title: "Reconciliation needs review", description: "Stored workflow data does not match the observed chain account. No settlement claim is made.", tone: "border-rose-300/15 bg-rose-300/[.05] text-rose-100", icon: ShieldAlert },
};

/** Presentation only: this component does not create, sign, submit, or reconcile transactions. */
export function EscrowStatusCard({ state, signature, updatedAt }: { state: EscrowViewState; signature?: string | null; updatedAt?: string | null }) {
  if (state === "loading") return <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-xl border border-white/[.08] bg-white/[.025] p-4 text-xs text-slate-300"><LoaderCircle aria-hidden="true" className="animate-spin text-violet-200" size={15} />Loading escrow status…</div>;
  const item = display[state];
  const Icon = item.icon;
  return <section aria-label="Escrow status" className={`rounded-xl border p-4 ${item.tone}`}>
    <div className="flex items-start gap-3"><Icon aria-hidden="true" size={16} className="mt-0.5 shrink-0" /><div className="min-w-0"><h3 className="text-xs font-medium">{item.title}</h3><p className="mt-1 text-[10px] leading-4 opacity-80">{item.description}</p>{signature && <p className="mt-2 break-all font-mono text-[9px] opacity-70">Signature: {signature}</p>}{updatedAt && <p className="mt-2 text-[9px] opacity-60">Observed {updatedAt}</p>}</div></div>
  </section>;
}
