import { Ed25519Program, type PublicKey, type VersionedTransactionResponse } from "@solana/web3.js";
import { ESCROW_PROGRAM_ID } from "./chain.ts";
import { actionKeys, addresses, discriminator, operations, type Agreement, type Council } from "./lifecycle.ts";

function requireMatch(ok: unknown): asserts ok {
  if (!ok) throw new Error("Lifecycle receipt mismatch.");
}

export function verifyReceipt(tx: VersionedTransactionResponse, signature: string, slot: number,
  state: Agreement, council: Council) {
  const { meta, transaction } = tx;
  const msg = transaction.message;
  requireMatch(tx.slot === slot && meta && meta.err === null && msg.version === "legacy" &&
    transaction.signatures.length === 1 && transaction.signatures[0] === signature &&
    msg.header.numRequiredSignatures === 1 && msg.header.numReadonlySignedAccounts === 0);
  const keys = msg.staticAccountKeys, actor = keys[0];
  const list = msg.compiledInstructions, ix = list.at(-1);
  requireMatch(ix && keys[ix.programIdIndex].equals(ESCROW_PROGRAM_ID));
  const data = Buffer.from(ix.data);
  const opening = state.revision === BigInt(1);
  const expected = actionKeys(state.project, actor, state.client, state.freelancer, opening);
  requireMatch(expected.length === ix.accountKeyIndexes.length && expected.every((key,i) => {
    const n = ix.accountKeyIndexes[i];
    return keys[n].equals(key.pubkey) && msg.isAccountWritable(n) === key.isWritable;
  }));
  const action = opening ? "open" : operations[data[24]];
  const index = opening ? 0 : data[25];
  requireMatch(action && state.items[index] && data.subarray(0,8).equals(discriminator(
    opening ? "global:open_agreement" : "global:lifecycle_action")));
  const attested = opening || action === "release";
  requireMatch(attested ? actor.equals(state.client) && list.length === 2 &&
    keys[list[0].programIdIndex].equals(Ed25519Program.programId) && !list[0].accountKeyIndexes.length : list.length === 1);
  requireMatch(action === "voteRefund" || action === "voteRelease" ?
    council.arbiters.some(k => k.equals(actor)) : actor.equals(state.client) || actor.equals(state.freelancer));
  if (opening) {
    requireMatch(data.length === 132 + state.items.length * 8 && data.subarray(8,40).equals(state.project) &&
      data.subarray(40,72).equals(state.freelancer.toBuffer()) && data.readBigUInt64LE(72) === state.deadline &&
      data.readUInt32LE(80) === state.items.length &&
      state.items.every((item,i) => data.readBigUInt64LE(84+i*8) === item.amount));
  } else {
    requireMatch(data.length === 90 && data.readBigUInt64LE(8) + BigInt(1) === state.revision);
    if (action === "offerSettlement" || action === "confirmSettlement") {
      const item = state.items[index];
      const clientShare = data.readBigUInt64LE(34), freelancerShare = data.readBigUInt64LE(42);
      requireMatch(item.settlementClientAmount === clientShare && item.settlementFreelancerAmount === freelancerShare &&
        clientShare + freelancerShare === item.deposited && item.settlementOffered &&
        (action === "offerSettlement" ? item.phase === "unresolved" && item.opener.equals(actor) :
          item.phase === "settled" && !item.opener.equals(actor)));
    }
  }
  // Use finalized integer deltas. Add the fee back only to the fee payer.
  const { agreement, vault } = addresses(state.project);
  const delta = (key: PublicKey) => {
    const n = keys.findIndex(k => k.equals(key));
    requireMatch(n >= 0 && [meta.preBalances[n],meta.postBalances[n],meta.fee].every(Number.isSafeInteger));
    return BigInt(meta.postBalances[n]) - BigInt(meta.preBalances[n]) + BigInt(n === 0 ? meta.fee : 0);
  };
  const zero = BigInt(0);
  const amount = opening ? zero : data.readBigUInt64LE(26);
  const settlementClient = !opening && action === "confirmSettlement" ? data.readBigUInt64LE(34) : zero;
  const settlementFreelancer = !opening && action === "confirmSettlement" ? data.readBigUInt64LE(42) : zero;
  const pay = action === "release" || action === "execute" && state.items[index].phase === "released";
  const refund = action === "confirm" || action === "execute" && state.items[index].phase === "refunded";
  const close = action === "close";
  requireMatch(close === state.closed && (action !== "execute" || pay || refund));
  if (opening) {
    requireMatch(delta(vault) === state.reserve && delta(agreement) > zero &&
      delta(actor) === -state.reserve - delta(agreement));
  } else {
    const client = close ? state.reserve : refund ? amount : action === "deposit" ? -amount :
      action === "confirmSettlement" ? settlementClient : zero;
    const freelancer = pay ? amount : action === "confirmSettlement" ? settlementFreelancer : zero;
    requireMatch(delta(agreement) === zero && delta(state.client) === client &&
      delta(state.freelancer) === freelancer && delta(vault) === -client - freelancer);
  }
  return action;
}
