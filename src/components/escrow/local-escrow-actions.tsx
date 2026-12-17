"use client";

import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { useWallet } from "@/components/wallet/wallet-provider";
import { EscrowStatusCard } from "@/components/escrow/escrow-status-card";

type Milestone = { title: string; status: string };
type Snapshot = { state: "not_created" | "finalized" | "inconsistent"; clientWallet: string; escrow: null | { address: string; totalAllocatedLamports: string; totalDepositedLamports: string; totalReleasedLamports: string; lifecycleStatus: string }; milestones: Array<{ index: number; fundedLamports: string; releasedLamports: string; status: string }>; transactions: Array<{ signature: string; type: string; chainState: string }> };

function errorText(body: unknown) { return typeof body === "object" && body !== null && "error" in body && typeof (body as { error: unknown }).error === "string" ? (body as { error: string }).error : "The local escrow action could not be completed."; }

export function LocalEscrowActions({ projectId, milestones }: { projectId: string; milestones: Milestone[] }) {
  const { publicKey, signAndSubmitLocalTransaction } = useWallet();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [latestSignature, setLatestSignature] = useState<string | null>(null);
  const [recoveryInput, setRecoveryInput] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const signatureStorageKey = `proofflow.local-escrow.signature.${projectId}`;
  let configuredRpc: URL | null = null;
  try { configuredRpc = new URL(process.env.NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL ?? ""); } catch { configuredRpc = null; }
  const localRuntime = process.env.NODE_ENV !== "production" && configuredRpc?.protocol === "http:" && ["127.0.0.1", "localhost", "::1"].includes(configuredRpc.hostname);

  useEffect(() => {
    if (!localRuntime) return;
    try {
      const savedSignature = window.sessionStorage.getItem(signatureStorageKey);
      if (savedSignature && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(savedSignature)) {
        setLatestSignature(savedSignature);
        setConfirmed(window.sessionStorage.getItem(signatureStorageKey + ".confirmed") === savedSignature);
      }
    } catch { /* Storage can be unavailable in restricted browser contexts. */ }
  }, [localRuntime, signatureStorageKey]);

  const refresh = useCallback(async () => {
    setLoadError(null);
    setLoadingStatus(true);
    try {
      const response = await fetch("/api/escrow/status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId }), cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(errorText(body));
      setSnapshot(body as Snapshot);
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Escrow status could not be loaded."); }
    finally { setLoadingStatus(false); }
  }, [projectId]);

  const clearPendingSignature = () => {
    setLatestSignature(null);
    setConfirmed(false);
    try {
      window.sessionStorage.removeItem(signatureStorageKey);
      window.sessionStorage.removeItem(signatureStorageKey + ".confirmed");
    } catch { /* A leftover public signature is harmless. */ }
  };

  useEffect(() => { if (localRuntime) void refresh(); }, [localRuntime, refresh]);

  const execute = async (endpoint: string, payload: Record<string, unknown>, action: string) => {
    if (busy || recoveryInput || latestSignature || loadError || loadingStatus || !walletMatches || snapshot?.state === "inconsistent") return;
    setBusy(true); setMessage(null);
    let submitted = false;
    try {
      const authorization = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId, ...payload }) });
      const authorizationBody = await authorization.json();
      if (!authorization.ok) throw new Error(errorText(authorizationBody));
      const signature = await signAndSubmitLocalTransaction(authorizationBody.serializedTransaction, authorizationBody.lastValidBlockHeight, (id) => {
        submitted = true;
        setLatestSignature(id);
        setMessage("Submitted to the local validator. Waiting for confirmation.");
        try { window.sessionStorage.setItem(signatureStorageKey, id); } catch { /* Keep the signature visible in memory. */ }
      });
      setConfirmed(true);
      try { window.sessionStorage.setItem(signatureStorageKey + ".confirmed", signature); } catch { /* Reload defaults to pending. */ }
      const reconciliation = await fetch("/api/escrow/reconcile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId, signature }) });
      const reconciliationBody = await reconciliation.json();
      if (reconciliation.ok && reconciliationBody.signature === signature && reconciliationBody.state === "finalized" && reconciliationBody.reconciled === true) {
        setMessage(`${action} finalized and reconciled with the local database.`);
        clearPendingSignature();
      }
      else if (reconciliation.ok && reconciliationBody.signature === signature && reconciliationBody.state === "failed") {
        clearPendingSignature();
        setMessage(`${action} failed on the local validator. No settlement was recorded.`);
      }
      else if (reconciliation.status === 202) setMessage(`${action} was submitted. Signature ${signature} is awaiting finality; retry reconciliation shortly.`);
      else throw new Error(errorText(reconciliationBody));
      await refresh();
    } catch (error) { setMessage(submitted ? "Settlement is unverified. Keep the signature and retry reconciliation." : error instanceof Error ? error.message : "The transaction needs review before retrying."); }
    finally { setBusy(false); }
  };

  const retryReconciliation = async (signature = latestSignature) => {
    if (busy || !signature || (latestSignature && latestSignature !== signature) || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) return;
    setBusy(true);
    try {
      const response = await fetch("/api/escrow/reconcile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId, signature }) });
      const body = await response.json();
      if (!response.ok || body.signature !== signature) {
        setMessage("Could not verify this signature. Check your session and retry reconciliation.");
      } else if (body.state === "finalized" && body.reconciled === true) {
        setRecoveryInput("");
        setMessage("Transaction finalized and reconciled with the local database.");
        clearPendingSignature();
      } else if (body.state === "failed") {
        clearPendingSignature();
        setMessage("The validator finalized this transaction as failed. No settlement was recorded.");
      } else if (latestSignature) {
        setConfirmed(body.state === "confirmed");
        setMessage("Transaction is still awaiting finality.");
      } else {
        setMessage("Finality unavailable. Check the signature and retry. Do not submit a new transaction.");
      }
      await refresh();
    } catch { setMessage("Could not refresh reconciliation. Keep the signature and retry."); }
    finally { setBusy(false); }
  };

  const remaining = snapshot?.escrow ? BigInt(snapshot.escrow.totalAllocatedLamports) - BigInt(snapshot.escrow.totalDepositedLamports) : BigInt(0);
  const approvedReleasable = (snapshot?.milestones ?? []).filter(item => item.status === "funded" && milestones[item.index]?.status === "approved" && BigInt(item.fundedLamports) > BigInt(item.releasedLamports));
  const walletMatches = Boolean(publicKey && snapshot?.clientWallet === publicKey);

  const blocked = busy || Boolean(recoveryInput) || loadingStatus || Boolean(loadError || latestSignature) || !walletMatches || snapshot?.state === "inconsistent";
  const state = loadError ? "unavailable" : latestSignature ? (confirmed ? "confirmed" : "pending") : snapshot?.state ?? "loading";
  if (!localRuntime) return null;
  return <section className="space-y-3 rounded-2xl border border-violet-300/15 bg-violet-300/[.025] p-4" aria-label="Local escrow controls">
    <div><h2 className="flex items-center gap-2 text-xs font-semibold text-white"><ShieldCheck size={14} className="text-violet-200" />Local escrow · validator testing</h2><p className="mt-1 text-[10px] leading-4 text-slate-400">Transactions use the isolated local validator. Approve each transaction in your wallet. Only local test funds are used.</p></div>
    <EscrowStatusCard state={state} signature={latestSignature ?? snapshot?.transactions[0]?.signature} />
    {loadError && <p role="alert" className="text-[10px] text-rose-200">{loadError}</p>}
    {snapshot && !publicKey && <p className="text-[10px] text-slate-400">Connect the assigned Client wallet to authorize local escrow actions.</p>}
    {snapshot && publicKey && !walletMatches && <p role="status" className="text-[10px] text-amber-100">The connected wallet does not match the assigned Client wallet. Switch wallets to continue.</p>}
    {snapshot?.escrow && <div className="grid gap-2 rounded-xl border border-white/[.07] bg-black/20 p-3 text-[10px] text-slate-300 sm:grid-cols-3"><p>Allocated: {snapshot.escrow.totalAllocatedLamports} lamports</p><p>Deposited: {snapshot.escrow.totalDepositedLamports} lamports</p><p>Released: {snapshot.escrow.totalReleasedLamports} lamports</p><p className="break-all sm:col-span-3">Escrow: {snapshot.escrow.address}</p></div>}
    {!latestSignature && <details className="text-xs leading-5 text-slate-300">
      <summary className="cursor-pointer py-2 text-violet-100">Recover a previous transaction</summary>
      <p>Use the public signature from your local wallet. This checks settlement without signing or sending another transaction. Never enter a private key.</p>
      <label className="my-2 block">Public transaction signature
        <input value={recoveryInput} disabled={busy} maxLength={88} spellCheck={false} autoComplete="off"
          onChange={event => setRecoveryInput(event.target.value.trim())}
          className="mt-1 block min-h-10 w-full rounded-lg border border-white/15 bg-black/20 px-2 font-mono" />
      </label>
      <button type="button" className="min-h-10 rounded-lg border border-violet-200/20 px-3 text-violet-100 disabled:opacity-50"
        disabled={busy || loadingStatus || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(recoveryInput)}
        onClick={() => void retryReconciliation(recoveryInput)}>Check and reconcile</button>
    </details>}
    {latestSignature && <p role="status" aria-live="polite" className="rounded-lg border border-amber-300/10 bg-amber-300/[.035] px-3 py-2 text-[10px] text-amber-100">A transaction signature is awaiting reconciliation. Retry reconciliation before starting another escrow transaction.</p>}
    {snapshot?.state === "not_created" && <button type="button" disabled={blocked} onClick={() => void execute("/api/escrow/initialize", {}, "Initialization")} className="rounded-lg bg-violet-400/15 px-3 py-2 text-[10px] text-violet-100 disabled:opacity-50">{busy ? "Processing…" : "Initialize local escrow"}</button>}
    {snapshot?.escrow && remaining > BigInt(0) && <button type="button" disabled={blocked} onClick={() => void execute("/api/escrow/deposit-authorization", { amountLamports: remaining.toString() }, "Deposit")} className="rounded-lg bg-violet-400/15 px-3 py-2 text-[10px] text-violet-100 disabled:opacity-50">{busy ? "Processing…" : `Deposit remaining allocation (${remaining.toString()} lamports)`}</button>}
    {approvedReleasable.map(item => <button type="button" key={item.index} disabled={blocked} onClick={() => void execute("/api/escrow/release-authorization", { milestoneIndex: item.index }, `Milestone ${item.index + 1} release`)} className="mr-2 rounded-lg bg-emerald-400/10 px-3 py-2 text-[10px] text-emerald-100 disabled:opacity-50">Release approved milestone {item.index + 1}</button>)}
    {latestSignature && <button type="button" disabled={busy} onClick={() => void retryReconciliation()} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[.08] px-3 py-2 text-[10px] text-slate-300 disabled:opacity-50"><RefreshCw size={12} />Retry reconciliation</button>}
    {message && <p role="status" aria-live="polite" className="[overflow-wrap:anywhere] text-[10px] text-slate-300">{message}</p>}
    <button type="button" onClick={() => void refresh()} disabled={busy || loadingStatus} className="inline-flex min-h-10 items-center gap-1.5 text-[11px] text-slate-300 disabled:opacity-50">{loadingStatus ? <LoaderCircle size={11} className="animate-spin" /> : <RefreshCw size={11} />} {loadingStatus ? "Refreshing…" : "Refresh status"}</button>
  </section>;
}
