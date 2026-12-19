// Explicit isolated validator harness. Never target the default CLI cluster.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { addresses, councilAddress, decodeAgreement, decodeCouncil, discriminator, instructions, u64 } from "../src/lib/escrow/lifecycle.ts";
import { ESCROW_PROGRAM_ID as programId } from "../src/lib/escrow/chain.ts";

if (process.env.NODE_ENV === "production") throw new Error("Local tests only.");
const rpcUrl = process.env.PROOFFLOW_LIFECYCLE_TEST_RPC_URL;
if (!rpcUrl) throw new Error("Set PROOFFLOW_LIFECYCLE_TEST_RPC_URL to an explicit loopback validator.");
const endpoint = new URL(rpcUrl);
if (endpoint.protocol !== "http:" || !["localhost", "127.0.0.1", "::1"].includes(endpoint.hostname) ||
    endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash) {
  throw new Error("Lifecycle tests require a plain HTTP loopback validator URL.");
}
const rpc = new Connection(endpoint.toString(), "confirmed");
function fixture(name, create = false) {
  const file = new URL("../supabase/.temp/flow-mvp/keys/" + name + ".json", import.meta.url);
  if (create && !existsSync(file)) writeFileSync(file, JSON.stringify([...Keypair.generate().secretKey]), { flag: "wx", mode: 0o600 });
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file, "utf8"))));
}
const authority = fixture("upgrade-authority");
const attestor = fixture("attestor");
const governors = [1,2,3].map(n => fixture("local-governor-" + n, true));
const arbiters = [1,2,3].map(n => fixture("local-arbiter-" + n, true));
const meta = (pubkey, isSigner = false, isWritable = false) => ({pubkey, isSigner, isWritable});
const ix = (name, keys, ...args) => new TransactionInstruction({programId, keys, data: Buffer.concat([discriminator("global:" + name), ...args])});
async function send(ixs, signers, reject = false) {
  const info = await rpc.getLatestBlockhash();
  const tx = new Transaction({feePayer:signers[0].publicKey, ...info}).add(...ixs);
  tx.sign(...signers);
  if (reject) {
    const { value } = await rpc.simulateTransaction(tx);
    assert.ok(value.err && value.logs?.some(l => l.includes("AnchorError")), "Expected on-chain constraint rejection.");
    return;
  }
  const signature = await rpc.sendRawTransaction(tx.serialize(), { preflightCommitment: "confirmed" });
  assert.equal((await rpc.confirmTransaction({signature,...info},"confirmed")).value.err, null);
  return signature;
}
async function main() {
  const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
  const [programData] = PublicKey.findProgramAddressSync([programId.toBuffer()],loader);
  assert.ok((await rpc.getAccountInfo(programId))?.executable);
  const keys = [meta(authority.publicKey,true,true),meta(councilAddress,false,true),meta(programId),meta(programData),meta(SystemProgram.programId)];
  if (!await rpc.getAccountInfo(councilAddress)) {
    await send([ix("setup_council",keys,...[...governors,...arbiters,attestor].map(k=>k.publicKey.toBuffer()))],[authority]);
  }
  const council = decodeCouncil((await rpc.getAccountInfo(councilAddress)).data);
  assert.ok(council.signer.equals(attestor.publicKey) && council.arbiters.every((p,i)=>p.equals(arbiters[i].publicKey)));
  const govern = (a,b) => ix("govern",[meta(a.publicKey,true),meta(b.publicKey,true),meta(councilAddress,false,true)],
    u64(council.epoch),Buffer.from([1]),Keypair.generate().publicKey.toBuffer());
  await send([govern(governors[0],governors[0])],[authority,governors[0]],true);
  await send([govern(governors[0],authority)],[authority,governors[0]],true);
  const p = Keypair.generate(), f = Keypair.generate();
  for (const wallet of [p,f,arbiters[0]]) {
    await send([SystemProgram.transfer({fromPubkey:authority.publicKey,toPubkey:wallet.publicKey,lamports:wallet===p ? 200000000 : 20000000})],[authority]);
  }
  const begin = async () => {
    const project = randomBytes(32);
    const {agreement,vault} = addresses(project);
    const state = async (level = "confirmed") => decodeAgreement((await rpc.getAccountInfo(agreement,level)).data);
    const terms = {client:p.publicKey,freelancer:f.publicKey,project,epoch:council.epoch,attestor};
    const valid = async () => BigInt(await rpc.getSlot()) + 110n;
    const amounts = [4000000n,6000000n];
    await send(instructions({...terms,actor:p.publicKey,action:"open",deadline:BigInt(Math.floor(Date.now()/1000)+86400),
      amounts,validUntil:await valid()}),[p]);
    const prepare = async (wallet, action, amount=0n, index=0) => instructions({...terms,
      actor:wallet.publicKey,revision:(await state()).revision,action,amount,index,commitment:randomBytes(32),validUntil:await valid()});
    const step = async (wallet, action, amount=0n, index=0, reject=false) =>
      send(await prepare(wallet,action,amount,index),[wallet],reject);
    await step(p,"deposit",10000000n,0,true);
    await step(f,"accept");
    await step(p,"deposit",10000000n);
    return {step,state,prepare,vault};
  };
  const {step,state,prepare,vault} = await begin();
  await step(p,"close",0n,0,true);
  await step(arbiters[0],"propose",10000000n,0,true);
  await step(p,"propose",10000000n);
  await step(p,"confirm",10000000n,0,true);
  const stale = await prepare(f,"confirm",10000000n);
  await step(p,"release",4000000n);
  await send(stale,[f],true);
  await step(p,"propose",6000000n);
  await step(f,"confirm",10000000n,0,true);
  const changed = await prepare(f,"confirm",6000000n);
  changed[0].keys[4].pubkey=authority.publicKey;
  await send(changed,[f],true);
  const before=await rpc.getBalance(p.publicKey);
  await step(f,"confirm",6000000n);
  assert.equal(await rpc.getBalance(p.publicKey)-before,6000000);
  await step(f,"confirm",6000000n,0,true);
  const cancelled=await state();
  assert.equal(cancelled.released,4000000n);
  assert.equal(cancelled.refunded,6000000n);
  assert.equal(cancelled.outstanding,0n);
  const rentBefore=await rpc.getBalance(p.publicKey);
  const close=await step(f,"close");
  assert.equal(BigInt(await rpc.getBalance(p.publicKey)-rentBefore),cancelled.reserve);
  const dispute=await begin();
  await dispute.step(f,"dispute",0n,1);
  await dispute.step(p,"release",6000000n,1,true);
  await dispute.step(p,"release",4000000n);
  await dispute.step(p,"respond",0n,1);
  await dispute.step(arbiters[0],"voteRefund",6000000n,1,true);
  await dispute.step(p,"propose",6000000n,0,true);
  await dispute.step(f,"close",0n,0,true);
  const dust=await begin();
  await dust.step(f,"propose",10000000n);
  await dust.step(p,"confirm",10000000n);
  await send([SystemProgram.transfer({fromPubkey:p.publicKey,toPubkey:dust.vault,lamports:1})],[p]);
  await dust.step(p,"close",0n,0,true);
  assert.equal((await rpc.confirmTransaction(close,"finalized")).value.err,null);
  assert.ok((await state("finalized")).closed);
  assert.equal(await rpc.getAccountInfo(vault,"finalized"),null);
  const next=Keypair.generate().publicKey;
  const rotation = (epoch,op) => ix("govern",[meta(governors[0].publicKey,true),meta(governors[1].publicKey,true),
    meta(councilAddress,false,true)], u64(epoch),Buffer.from([op]),next.toBuffer());
  const quorum=[authority,governors[0],governors[1]];
  await send([rotation(council.epoch,1)],quorum);
  await send([rotation(council.epoch+1n,2)],quorum,true);
  await send([rotation(council.epoch+1n,3)],quorum);
  assert.ok(decodeCouncil((await rpc.getAccountInfo(councilAddress)).data).signer.equals(attestor.publicKey));
  console.log("PASS local governance rejection, consent races, exact refunds, preserved release, case isolation, vault close and surplus guards");
}
main().catch(error=>{
  console.error("Local lifecycle verification failed",error.name,error.message?.replace(/[A-Za-z0-9]{24,}/g,"[filtered]").slice(0,340),error.stack?.split("\n").filter(l=>l.includes("lifecycle-local.mjs")).map(l=>l.split("mjs:").at(-1)),
    error.logs?.filter(line=>/failed|Error|consumed/.test(line)).map(l=>l.slice(0,160)));
  process.exitCode=1;
});
