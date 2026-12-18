"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet } from "@/components/wallet/wallet-provider";

type Option = { action: string; label: string; index: number; amount: string; evidence: boolean };
type View = {
  wallet: string;
  role: string;
  revision: string;
  options: Option[];
  items: { index: number; amount: string; deposited: string; phase: string; votes: number; opener?: string;
    settlementOffered?: boolean; settlementClientAmount?: string; settlementFreelancerAmount?: string }[];
  outstanding: string;
  released: string;
  refunded: string;
  accepted: boolean;
  expired: boolean;
  missing: boolean;
  candidate: string | null;
  surplus: string;
};

export function LocalLifecycleActions({ projectId }: { projectId: string }) {
  const { publicKey, signAndSubmitLocalTransaction } = useWallet();
  const [view, setView] = useState<View | null>(null);
  const [message, setMessage] = useState("Loading finalized escrow");
  const [evidence, setEvidence] = useState("");
  const [clientShares, setClientShares] = useState<Record<number,string>>({});
  const [busy, setBusy] = useState(false);
  const [pendingSignature, setPendingSignature] = useState<string | null>(null);
  const retryTimer = useRef<number | null>(null);
  const reconciling = useRef(false);
  const pendingKey = `proofflow.local-lifecycle.signature.${projectId}`;

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/escrow/lifecycle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId }),
        cache: "no-store",
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to load escrow.");
      setView(body);
      setMessage(body.missing ? "Finalized transaction needs reconciliation." : "Finalized status loaded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to load escrow.");
    }
  }, [projectId]);

  const clearPending = useCallback(() => {
    window.sessionStorage.removeItem(pendingKey);
    setPendingSignature(null);
  }, [pendingKey]);

  const reconcile = useCallback(async (signature: string) => {
    if (reconciling.current) return;
    reconciling.current = true;
    try {
      const response = await fetch("/api/escrow/lifecycle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId, signature }),
        cache: "no-store",
      });
      const body = await response.json();
      if (response.status === 202) {
        setMessage("Waiting for finalized confirmation.");
        retryTimer.current = window.setTimeout(() => void reconcile(signature), 2_000);
        return;
      }
      if (!response.ok) {
        if (response.status === 409 && body.error === "Transaction rejected. Refresh finalized state.") {
          clearPending();
        }
        setMessage(body.error || "Finalized transaction could not be reconciled.");
        return;
      }
      clearPending();
      setMessage("Finalized action reconciled.");
      await refresh();
    } catch {
      setMessage("Finalized receipt check failed. The transaction signature is saved for retry.");
      retryTimer.current = window.setTimeout(() => void reconcile(signature), 2_000);
    } finally {
      reconciling.current = false;
    }
  }, [clearPending, projectId, refresh]);

  useEffect(() => {
    setPendingSignature(window.sessionStorage.getItem(pendingKey));
    void refresh();
    return () => {
      if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
    };
  }, [pendingKey, refresh]);

  useEffect(() => {
    if (!pendingSignature) return;
    retryTimer.current = window.setTimeout(() => void reconcile(pendingSignature), 500);
    return () => {
      if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
    };
  }, [pendingSignature, reconcile]);

  async function submit(option: Option, signature?: string) {
    if (signature) {
      await reconcile(signature);
      return;
    }
    if (!view || pendingSignature) return;
    setBusy(true);
    try {
      const item = view.items.find(value => value.index === option.index);
      let settlementClientAmount: string | undefined, settlementFreelancerAmount: string | undefined;
      if (option.action === "offerSettlement") {
        const clientShare = BigInt(clientShares[option.index] ?? "-1");
        const deposited = BigInt(item?.deposited ?? "0");
        if (clientShare < BigInt(0) || clientShare > deposited) throw new Error("Enter the Client share in lamports.");
        settlementClientAmount = String(clientShare);
        settlementFreelancerAmount = String(deposited - clientShare);
      } else if (option.action === "confirmSettlement") {
        settlementClientAmount = item?.settlementClientAmount;
        settlementFreelancerAmount = item?.settlementFreelancerAmount;
        if (!settlementClientAmount || !settlementFreelancerAmount) throw new Error("Settlement offer is unavailable.");
      }
      const payload = {
        projectId,
        action: option.action,
        index: option.index,
        revision: view.revision,
        ...(settlementClientAmount !== undefined && settlementFreelancerAmount !== undefined
          ? { settlementClientAmount, settlementFreelancerAmount } : {}),
        ...(option.evidence
          ? {
              commitment: await crypto.subtle.digest("SHA-256", new TextEncoder().encode(evidence))
                .then(value => Array.from(new Uint8Array(value), byte => byte.toString(16).padStart(2, "0")).join("")),
            }
          : {}),
      };
      const response = await fetch("/api/escrow/lifecycle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Action unavailable.");
      const submittedSignature = await signAndSubmitLocalTransaction(
        body.serializedTransaction,
        body.lastValidBlockHeight,
        value => {
          window.sessionStorage.setItem(pendingKey, value);
          setPendingSignature(value);
          setMessage("Submitted. Waiting for finalization.");
        },
      );
      await reconcile(submittedSignature);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Transaction failed.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Local escrow lifecycle" className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-4">
      <h2 className="text-sm font-semibold">Escrow lifecycle · local testing</h2>
      <p role="status" className="text-xs text-slate-300">{message}</p>
      {view && <>
        <p className="text-xs">{view.role} · revision {view.revision} · {view.accepted ? "accepted" : "awaiting acceptance"} · {view.expired ? "expired" : "active"}</p>
        <p className="text-xs">Outstanding {view.outstanding} lamports · released {view.released} · refunded {view.refunded} · surplus {view.surplus}</p>
        {view.items.map(item => <div key={item.index} className="space-y-1 text-xs">
          <p>Milestone {item.index + 1}: {item.phase}, {item.deposited}/{item.amount} lamports, {item.votes} votes</p>
          {item.settlementOffered && <p>Settlement offer: Client {item.settlementClientAmount} + Freelancer {item.settlementFreelancerAmount} lamports</p>}
          {item.phase === "unresolved" && (!item.settlementOffered || item.opener === view.wallet) && <label className="block">Client share in lamports
            <input inputMode="numeric" pattern="[0-9]*" aria-label={`Milestone ${item.index + 1} Client settlement share in lamports`}
              value={clientShares[item.index] ?? ""} onChange={event => setClientShares(values => ({...values,[item.index]:event.target.value}))}
              className="ml-2 w-44 rounded bg-slate-900 p-1" />
          </label>}
        </div>)}
        {view.options.some(option => option.evidence) && <label className="block text-xs">Case summary<textarea maxLength={2000} value={evidence} onChange={event => setEvidence(event.target.value)} className="mt-1 block w-full rounded bg-slate-900 p-2" /></label>}
        {view.missing && view.candidate && <button disabled={busy} onClick={() => void submit({ action: "", label: "", index: 0, amount: "0", evidence: false }, view.candidate!)} className="rounded border px-3 py-2 text-xs">Reconcile finalized transaction</button>}
        {pendingSignature && <button disabled={busy} onClick={() => void reconcile(pendingSignature)} className="rounded border px-3 py-2 text-xs">Retry receipt reconciliation</button>}
        {view.options.map((option, index) => <button key={`${option.action}-${option.index}-${index}`} disabled={busy || !!pendingSignature || !publicKey || publicKey !== view.wallet || (option.evidence && !evidence.trim())} onClick={() => void submit(option)} className="mr-2 rounded border border-white/20 px-3 py-2 text-xs disabled:opacity-40">{option.label}{option.amount !== "0" ? ` (${option.amount} lamports)` : ""}</button>)}
      </>}
      <button disabled={busy} onClick={() => void refresh()} className="rounded border px-3 py-2 text-xs">Refresh</button>
    </section>
  );
}
