"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, ExternalLink, LoaderCircle, LogOut, RefreshCw, Wallet, X, Zap } from "lucide-react";
import { useWallet } from "@/components/wallet/wallet-provider";
import { createClient } from "@/lib/supabase/client";
import { SOLANA_APP_NETWORK } from "@/lib/solana-network";

type VerificationState = "idle" | "requesting-challenge" | "awaiting-signature" | "verifying" | "verified" | "expired" | "failed" | "already-registered";
type RegisteredWallet = { wallet_address: string; verified_at: string } | null;

function shortenAddress(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

function responseError(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload !== null && "error" in payload) {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === "string") return error;
  }
  return fallback;
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return window.btoa(binary);
}

function waitForDisplayFrame() {
  return new Promise<void>(resolve => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
  });
}

export function WalletConnectionControl() {
  const {
    isPhantomAvailable,
    publicKey,
    status,
    error,
    balanceLamports,
    balanceStatus,
    balanceError,
    devnetRpcStatus,
    connect,
    disconnect,
    signMessage,
    refreshBalance,
    clearError,
  } = useWallet();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [verificationState, setVerificationState] = useState<VerificationState>("idle");
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [registeredWallet, setRegisteredWallet] = useState<RegisteredWallet>(null);
  const [registeredWalletStatus, setRegisteredWalletStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const publicKeyRef = useRef(publicKey);
  const previousPublicKeyRef = useRef(publicKey);
  const flowWalletRef = useRef<string | null>(null);
  const flowActiveRef = useRef(false);
  const flowAbortedRef = useRef(false);
  const submissionLock = useRef(false);

  publicKeyRef.current = publicKey;

  useEffect(() => setMounted(true), []);

  const loadRegisteredWallet = useCallback(async () => {
    setRegisteredWalletStatus("loading");
    try {
      // This uses the browser's normal Supabase session and the own-wallet RLS
      // policy. No service-role client or user ID is used in the UI.
      const { data, error: queryError } = await createClient()
        .from("user_wallets")
        .select("wallet_address, verified_at")
        .maybeSingle();
      if (queryError) throw queryError;
      setRegisteredWallet(data);
      setRegisteredWalletStatus("loaded");
      return data as RegisteredWallet;
    } catch {
      setRegisteredWalletStatus("error");
      return null;
    }
  }, []);

  useEffect(() => {
    if (dialogOpen) void loadRegisteredWallet();
  }, [dialogOpen, loadRegisteredWallet]);

  useEffect(() => {
    const previousPublicKey = previousPublicKeyRef.current;
    previousPublicKeyRef.current = publicKey;

    if (previousPublicKey === publicKey) return;

    if (
      flowActiveRef.current &&
      flowWalletRef.current &&
      publicKey !== flowWalletRef.current
    ) {
      flowAbortedRef.current = true;
      setVerificationState("failed");
      setVerificationError("The connected wallet changed during verification. Start again to request a new challenge.");
      return;
    }

    // Local flow results belong to the prior connected account. Keep the
    // database registration visible independently of the current Phantom key.
    setVerificationState("idle");
    setVerificationError(null);
  }, [publicKey]);

  useEffect(() => {
    if (dialogOpen) {
      wasOpen.current = true;
      dialogRef.current?.focus();
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && status !== "connecting") {
          setDialogOpen(false);
          return;
        }
        if (event.key === "Tab") {
          const targets = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]');
          if (!targets?.length) return;
          const first = targets[0];
          const last = targets[targets.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current?.contains(document.activeElement))) {
            event.preventDefault();
            first.focus();
          }
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => {
        window.removeEventListener("keydown", onKeyDown);
        document.body.style.overflow = previousOverflow;
      };
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      triggerRef.current?.focus();
    }
  }, [dialogOpen, status]);

  const openDialog = () => {
    clearError();
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (status === "connecting") return;
    setDialogOpen(false);
  };

  const verifyWallet = async () => {
    const walletAddress = publicKeyRef.current;
    if (!walletAddress || submissionLock.current) return;

    if (registeredWallet?.wallet_address === walletAddress) {
      setVerificationState("verified");
      setVerificationError(null);
      return;
    }
    if (registeredWallet && registeredWallet.wallet_address !== walletAddress) {
      setVerificationState("already-registered");
      setVerificationError("Your ProofFlow account already has a different verified wallet.");
      return;
    }

    submissionLock.current = true;
    flowActiveRef.current = true;
    flowWalletRef.current = walletAddress;
    flowAbortedRef.current = false;
    setVerificationState("requesting-challenge");
    setVerificationError(null);
    let failureState: "expired" | "already-registered" | "failed" = "failed";

    const ensureWalletUnchanged = () => {
      if (flowAbortedRef.current || publicKeyRef.current !== walletAddress) {
        throw new Error("The connected wallet changed during verification. Start again to request a new challenge.");
      }
    };

    try {
      const challengeResponse = await fetch("/api/wallet/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress }),
      });
      const challengePayload: unknown = await challengeResponse.json().catch(() => null);
      if (!challengeResponse.ok) {
        const message = responseError(challengePayload, "Unable to request a wallet verification challenge.");
        if (challengeResponse.status === 429) {
          throw new Error("Too many verification attempts. Please wait before trying again.");
        }
        if (challengeResponse.status === 410) {
          failureState = "expired";
          throw new Error(message);
        }
        throw new Error(message);
      }

      if (
        typeof challengePayload !== "object" ||
        challengePayload === null ||
        !("challengeId" in challengePayload) ||
        typeof challengePayload.challengeId !== "string" ||
        !("message" in challengePayload) ||
        typeof challengePayload.message !== "string"
      ) {
        throw new Error("The verification service returned an invalid challenge.");
      }

      ensureWalletUnchanged();
      setVerificationState("awaiting-signature");
      await waitForDisplayFrame();
      ensureWalletUnchanged();

      // Phantom displays this exact server-issued UTF-8 message for approval.
      const messageBytes = new TextEncoder().encode(challengePayload.message);
      const signature = await signMessage(messageBytes);
      ensureWalletUnchanged();

      setVerificationState("verifying");
      const verifyResponse = await fetch("/api/wallet/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: challengePayload.challengeId,
          signature: bytesToBase64(signature),
        }),
      });
      const verifyPayload: unknown = await verifyResponse.json().catch(() => null);
      if (!verifyResponse.ok) {
        if (verifyResponse.status === 410) {
          failureState = "expired";
          throw new Error("The challenge expired. Start again to request a new one.");
        }
        if (verifyResponse.status === 409) {
          const apiError = responseError(verifyPayload, "");
          const normalizedApiError = apiError.toLowerCase();
          if (normalizedApiError.includes("wallet") && normalizedApiError.includes("already registered")) {
            failureState = "already-registered";
            throw new Error(apiError);
          }

          failureState = "failed";
          throw new Error("This challenge has already been used or is no longer valid. Start verification again to request a fresh challenge.");
        }
        throw new Error(responseError(verifyPayload, "Wallet verification failed. Please try again."));
      }

      if (
        typeof verifyPayload !== "object" ||
        verifyPayload === null ||
        !("status" in verifyPayload) ||
        verifyPayload.status !== "verified" ||
        !("walletAddress" in verifyPayload) ||
        verifyPayload.walletAddress !== walletAddress
      ) {
        throw new Error("The verification service returned an unexpected result.");
      }

      const connectedWalletStillMatches = publicKeyRef.current === walletAddress && !flowAbortedRef.current;
      setVerificationState(connectedWalletStillMatches ? "verified" : "failed");
      setVerificationError(connectedWalletStillMatches
        ? null
        : "This wallet was registered successfully, but Phantom changed accounts. The registered wallet is shown separately.");
      await loadRegisteredWallet();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Wallet verification failed. Please try again.";
      setVerificationState(failureState);
      setVerificationError(message);
    } finally {
      flowActiveRef.current = false;
      flowWalletRef.current = null;
      submissionLock.current = false;
    }
  };

  const verificationBusy = submissionLock.current || verificationState === "requesting-challenge" || verificationState === "awaiting-signature" || verificationState === "verifying";
  const connectedWalletIsVerified = Boolean(publicKey && registeredWallet?.wallet_address === publicKey);
  const verificationLabel = connectedWalletIsVerified
    ? "Verified"
    : verificationState === "awaiting-signature"
    ? "Awaiting signature approval"
    : verificationState === "requesting-challenge"
      ? "Preparing verification"
    : verificationState === "verifying"
      ? "Verifying wallet ownership"
      : verificationState === "expired"
          ? "Expired challenge"
          : verificationState === "already-registered"
            ? "Wallet already registered elsewhere"
            : verificationState === "failed"
              ? "Verification failed"
              : publicKey
                ? "Connected · not verified"
                : "Disconnected";

  return <>
    <button
      ref={triggerRef}
      type="button"
      onClick={openDialog}
      aria-label={publicKey ? `Connected wallet ${publicKey}. Manage wallet connection` : "Connect Phantom wallet"}
      className="inline-flex h-7 max-w-[156px] items-center gap-1.5 rounded-lg border border-white/[.08] bg-white/[.025] px-2 text-[9px] font-medium text-slate-200 transition hover:border-violet-300/25 hover:bg-violet-300/[.06] sm:px-2.5"
    >
      <Wallet aria-hidden="true" size={12} className="shrink-0 text-violet-200" />
      <span className="truncate">{status === "checking" ? "Checking wallet" : publicKey ? shortenAddress(publicKey) : "Connect wallet"}</span>
      {registeredWallet && <span aria-label="Verified wallet registered" className="size-1.5 shrink-0 rounded-full bg-emerald-400" />}
      {!registeredWallet && publicKey && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-amber-300" />}
    </button>

    {dialogOpen && mounted && createPortal(<div className="fixed inset-0 z-[1000] isolate grid place-items-center bg-[#05050a]/90 p-4" onMouseDown={event => { if (event.target === event.currentTarget) closeDialog(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="wallet-dialog-title" aria-describedby="wallet-dialog-description" tabIndex={-1} className="relative z-[1001] max-h-[calc(100dvh-2rem)] w-full max-w-[440px] overflow-y-auto rounded-2xl border border-violet-300/20 bg-[#10101a] p-5 shadow-[0_24px_90px_rgba(0,0,0,.8)] outline-none sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl border border-violet-300/15 bg-violet-300/[.1] text-violet-200"><Zap aria-hidden="true" size={19} fill="currentColor" /></span>
            <div><p className="text-[10px] font-medium uppercase tracking-[.16em] text-violet-300">ProofFlow wallet</p><h2 id="wallet-dialog-title" className="mt-1 text-lg font-semibold tracking-tight text-white">{publicKey ? "Wallet connection and verification" : "Connect Phantom"}</h2></div>
          </div>
          <button type="button" onClick={closeDialog} disabled={status === "connecting"} aria-label="Close wallet dialog" className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white/[.06] hover:text-white disabled:opacity-40"><X aria-hidden="true" size={16} /></button>
        </div>

        <p id="wallet-dialog-description" className="mt-4 text-xs leading-5 text-slate-400">
          {publicKey ? "A connected wallet is not verified until ProofFlow confirms ownership with a message signature." : "Connect Phantom to share its public address with ProofFlow. You will approve the connection request in Phantom."}
        </p>

        {!publicKey && <p role="status" className="mt-4 rounded-xl border border-white/[.08] bg-black/20 p-3 text-[10px] text-slate-300">{status === "checking" ? "Checking Phantom connection…" : "Disconnected · no wallet is currently connected."}</p>}

        <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[.07] bg-black/20 px-3.5 py-3">
          <div><p className="text-[9px] uppercase tracking-wide text-slate-500">Read-only wallet balance network</p><p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-100"><span className={`size-1.5 rounded-full ${devnetRpcStatus === "verified" ? "bg-emerald-400" : devnetRpcStatus === "error" ? "bg-rose-400" : "bg-amber-300"}`} /> {SOLANA_APP_NETWORK.label}</p></div>
          <span className="rounded-md border border-violet-300/10 bg-violet-300/[.06] px-2 py-1 text-[8px] font-medium uppercase tracking-wide text-violet-200">Devnet only</span>
        </div>

        <p role="note" className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/15 bg-amber-300/[.05] p-3 text-[10px] leading-4 text-amber-100"><AlertCircle aria-hidden="true" size={13} className="mt-0.5 shrink-0" />Phantom does not expose its selected Solana cluster here, so ProofFlow cannot verify that the wallet is set to Devnet. Confirm Devnet in Phantom. ProofFlow independently verifies its Devnet RPC before showing a balance.</p>

        {publicKey && <div className="mt-4 rounded-xl border border-white/[.08] bg-black/20 p-3"><p className="flex items-center gap-2 text-[10px] font-medium text-slate-200"><Wallet aria-hidden="true" size={14} className="text-violet-200" /> Connected · not proof of ownership</p><p className="mt-2 break-all font-mono text-[10px] leading-5 text-slate-300">{publicKey}</p></div>}

        <div className={`mt-3 rounded-xl border p-3 ${registeredWallet ? "border-emerald-300/15 bg-emerald-300/[.045]" : "border-white/[.07] bg-black/20"}`}>
          <p className="flex items-center gap-2 text-[10px] font-medium text-slate-200"><CheckCircle2 aria-hidden="true" size={14} className={registeredWallet ? "text-emerald-300" : "text-slate-500"} /> Verified wallet</p>
          {registeredWalletStatus === "loading" && <p role="status" className="mt-2 text-[10px] text-slate-400">Loading registered wallet…</p>}
          {registeredWalletStatus === "error" && <div className="mt-2 flex items-center justify-between gap-2"><p role="alert" className="text-[10px] text-rose-200">Could not load your registered wallet.</p><button type="button" onClick={() => void loadRegisteredWallet()} className="text-[9px] text-violet-200 hover:text-white">Retry</button></div>}
          {registeredWalletStatus === "loaded" && registeredWallet && <><p className="mt-2 break-all font-mono text-[10px] leading-5 text-emerald-100">{registeredWallet.wallet_address}</p><p className="mt-1 text-[9px] text-emerald-200">Verified and registered with ProofFlow.</p></>}
          {registeredWalletStatus === "loaded" && !registeredWallet && <p className="mt-2 text-[10px] text-slate-500">No wallet is registered to this ProofFlow account.</p>}
          {registeredWalletStatus === "idle" && <p className="mt-2 text-[10px] text-slate-500">Registration status has not been loaded.</p>}
        </div>

        <div className="mt-3 rounded-xl border border-white/[.07] bg-black/20 p-3">
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-[9px] uppercase tracking-wide text-slate-500">Devnet SOL balance</p><p aria-live="polite" className="mt-1 text-sm font-semibold text-white">{balanceStatus === "loading" ? "Reading Devnet balance…" : balanceStatus === "loaded" && balanceLamports !== null ? `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(balanceLamports / SOLANA_APP_NETWORK.lamportsPerSol)} SOL` : balanceStatus === "error" ? "Balance unavailable" : publicKey ? "Balance not loaded" : "Connect wallet to read balance"}</p></div>
            <button type="button" onClick={() => void refreshBalance()} disabled={!publicKey || balanceStatus === "loading"} aria-label="Refresh Devnet SOL balance" className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 text-[9px] font-medium text-slate-300 transition hover:border-violet-300/25 hover:bg-violet-300/[.06] disabled:cursor-not-allowed disabled:opacity-40">{balanceStatus === "loading" ? <LoaderCircle aria-hidden="true" size={12} className="animate-spin" /> : <RefreshCw aria-hidden="true" size={12} />} Refresh</button>
          </div>
          <p className="mt-2 text-[9px] leading-4 text-slate-500">Read-only account data from Solana Devnet. Devnet SOL is for testing and has no real monetary value.</p>
          {devnetRpcStatus === "verified" && <p className="mt-2 text-[9px] text-emerald-200">ProofFlow RPC cluster verified as Devnet.</p>}
          {balanceError && <p role="alert" className="mt-2 flex items-start gap-1.5 text-[9px] leading-4 text-rose-200"><AlertCircle aria-hidden="true" size={12} className="mt-0.5 shrink-0" />{balanceError}</p>}
        </div>

        {publicKey && <div className="mt-4 rounded-xl border border-violet-300/15 bg-violet-300/[.045] p-3">
          <p className="flex items-center justify-between gap-3 text-[10px] font-medium text-slate-100"><span>Ownership status</span><span className={`rounded-full px-2 py-1 text-[8px] ${connectedWalletIsVerified ? "bg-emerald-300/10 text-emerald-200" : verificationState === "expired" || verificationState === "failed" || verificationState === "already-registered" ? "bg-rose-300/10 text-rose-200" : "bg-amber-300/10 text-amber-100"}`}>{verificationLabel}</span></p>
          {(verificationState === "requesting-challenge" || verificationState === "awaiting-signature" || verificationState === "verifying") && <p role="status" className="mt-2 flex items-start gap-2 text-[10px] leading-4 text-violet-100"><LoaderCircle aria-hidden="true" size={13} className="mt-0.5 shrink-0 animate-spin" />{verificationState === "requesting-challenge" ? "Preparing a one-time wallet ownership challenge…" : verificationState === "awaiting-signature" ? "Phantom will ask you to sign a wallet ownership verification message. This is a message signature only; it does not submit a transaction or spend SOL." : "Checking your signature and registering the wallet…"}</p>}
          {verificationError && <p role="alert" className="mt-2 flex items-start gap-2 text-[10px] leading-4 text-rose-200"><AlertCircle aria-hidden="true" size={13} className="mt-0.5 shrink-0" />{verificationError}</p>}
          {connectedWalletIsVerified && <p role="status" className="mt-2 flex items-start gap-2 text-[10px] leading-4 text-emerald-200"><CheckCircle2 aria-hidden="true" size={13} className="mt-0.5 shrink-0" />ProofFlow confirmed ownership of this wallet.</p>}
        </div>}

        {error && <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-rose-300/15 bg-rose-300/[.06] p-3 text-[10px] leading-4 text-rose-200"><AlertCircle aria-hidden="true" size={14} className="mt-0.5 shrink-0" />{error}</p>}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          {publicKey ? <>
            <button type="button" onClick={() => void verifyWallet()} disabled={verificationBusy || registeredWalletStatus === "loading"} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-purple-500 px-4 text-xs font-semibold text-white shadow-[0_6px_22px_rgba(124,58,237,.24)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60">
              {verificationBusy ? <><LoaderCircle aria-hidden="true" size={14} className="animate-spin" />{verificationState === "requesting-challenge" ? "Preparing…" : verificationState === "awaiting-signature" ? "Approve in Phantom" : "Verifying…"}</> : connectedWalletIsVerified ? <><CheckCircle2 aria-hidden="true" size={14} />Wallet verified</> : <><CheckCircle2 aria-hidden="true" size={14} />Verify wallet ownership</>}
            </button>
            <button type="button" onClick={async () => { const done = await disconnect(); if (done) setDialogOpen(false); }} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-white/[.09] bg-white/[.035] px-4 text-xs font-medium text-slate-200 transition hover:border-rose-300/20 hover:bg-rose-300/[.06] hover:text-rose-100"><LogOut aria-hidden="true" size={14} /> Disconnect wallet</button>
          </> : isPhantomAvailable ? <button type="button" onClick={() => void connect()} disabled={status === "connecting"} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-purple-500 px-4 text-xs font-semibold text-white shadow-[0_6px_22px_rgba(124,58,237,.24)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-65">{status === "connecting" ? <><LoaderCircle aria-hidden="true" size={14} className="animate-spin" /> Waiting for Phantom…</> : <><Wallet aria-hidden="true" size={14} /> Connect Phantom</>}</button> : <a href="https://phantom.com/" target="_blank" rel="noreferrer" className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-purple-500 px-4 text-xs font-semibold text-white shadow-[0_6px_22px_rgba(124,58,237,.24)] transition hover:brightness-110">Get Phantom <ExternalLink aria-hidden="true" size={13} /></a>}
          <button type="button" onClick={closeDialog} disabled={status === "connecting"} className="h-10 rounded-xl px-4 text-xs text-slate-400 transition hover:bg-white/[.04] hover:text-white disabled:opacity-40">{publicKey ? "Done" : "Cancel"}</button>
        </div>

        <p className="mt-4 border-t border-white/[.06] pt-3 text-center text-[9px] text-slate-600">ProofFlow never asks for your recovery phrase or private keys.</p>
      </div>
    </div>, document.body)}
  </>;
}
