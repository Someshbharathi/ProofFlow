import { PublicKey } from "@solana/web3.js";
import type { Action, Agreement, Council } from "./lifecycle.ts";

export function availableActions(state: Agreement | null, council: Council, actor: PublicKey,
  client: PublicKey, deadline: bigint, now: bigint, approved: boolean[], surplus: bigint) {
  const choices: { action: Action; label: string; index: number; amount: string; evidence: boolean }[] = [];
  const zero = BigInt(0);
  function add(action: Action, label: string, amount = zero, index = 0, evidence = false) {
    choices.push({ action, label, amount: String(amount), index, evidence });
  }
  const isClient = actor.equals(client);
  const active = !council.suspended && now < deadline;
  if (!state) {
    if (isClient && active) add("open","Open agreement");
    return choices;
  }
  if (state.closed) return choices;
  const seat = council.arbiters.findIndex(k => k.equals(actor));
  const participant = isClient || state.freelancer.equals(actor);
  const pending = state.items.filter(i => i.phase === "pending");
  const held = state.items.some(i => !["pending","released","refunded","settled"].includes(i.phase));
  const remaining = pending.reduce((sum,i) => sum + i.amount - i.deposited,zero);
  const funded = state.items.every(i => i.deposited === i.amount || ["refunded","settled"].includes(i.phase));
  if (participant) {
    if (active && !isClient && !state.accepted) add("accept","Accept terms");
    if (active && isClient && state.accepted && remaining > zero &&
        !state.items.some(i => !["pending","refunded","settled"].includes(i.phase) && i.deposited < i.amount))
      add("deposit","Fund remaining milestones",remaining);
    if (!held && pending.length) {
      if (state.cancellation.equals(PublicKey.default)) add("propose","Propose cancellation",state.outstanding);
      else {
        if (!state.cancellation.equals(actor)) add("confirm","Confirm cancellation and refund Client",state.outstanding);
        add("withdrawProposal","Dismiss cancellation");
      }
    }
    if (!held && !pending.length && !state.outstanding && !surplus) add("close","Close vault and return Client rent",state.reserve);
  }
  state.items.forEach((i,n) => {
    const before = now < i.until;
    const appealReview = i.phase === "appealed";
    const voteWindow = appealReview ? before : ["disputed", "review"].includes(i.phase) && !before;
    if (!council.suspended && seat >= 0 && !participant && voteWindow && !i.votes[seat]) {
      add("voteRefund",appealReview ? "Appeal panel: vote to refund Client" : "Vote to refund Client",i.deposited,n,true);
      if (i.amount === i.deposited) add("voteRelease",appealReview ? "Appeal panel: vote to pay Freelancer" : "Vote to pay Freelancer",i.amount,n,true);
    }
    if (!participant || !state.accepted) return;
    if (i.phase === "pending" && i.deposited > zero) {
      if (active && isClient && approved[n] && funded) add("release","Pay approved milestone",i.amount,n);
      add("dispute","Dispute allocation",zero,n,true);
      if (now >= deadline) add("challenge","Start 30-day inactivity challenge",zero,n,true);
    }
    if (["inactive","disputed"].includes(i.phase) && before && !i.opener.equals(actor) && !i.response.some(Boolean))
      add("respond","Respond to case",zero,n,true);
    if (i.phase === "proposed") {
      if (before) {
        if (!i.appealed) add("appeal","Appeal and freeze award",zero,n,true);
      } else {
        add("execute",i.award === 1
          ? (i.appealed ? "Execute final appeal award: refund Client" : "Execute Client refund")
          : (i.appealed ? "Execute final appeal award: pay Freelancer" : "Execute Freelancer payment"),i.deposited,n);
      }
    }
    if (i.phase === "inactive" && !before) add("escalate","Escalate to arbitration review",zero,n);
    if (i.phase === "appealed" && !before) add("finalizeNoQuorum","Close appeal review without a transfer",zero,n);
    if (i.phase === "unresolved") {
      if (i.settlementOffered) {
        if (!i.opener.equals(actor)) add("confirmSettlement","Confirm mutual settlement",zero,n);
        else add("offerSettlement","Replace settlement offer",zero,n);
      } else add("offerSettlement","Offer mutual settlement",zero,n);
    }
  });
  return choices;
}
