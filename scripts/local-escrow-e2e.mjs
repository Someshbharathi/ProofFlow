import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { Connection, Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import nacl from "tweetnacl";

const baseUrl = process.env.LOCAL_APP_URL ?? "http://127.0.0.1:3100";
const rpcUrl = process.env.LOCAL_SOLANA_RPC_URL ?? "http://127.0.0.1:8899";
const dbUrl = process.env.LOCAL_SUPABASE_URL;
const anonKey = process.env.LOCAL_SUPABASE_PUBLISHABLE_KEY;
const serviceKey = process.env.LOCAL_SUPABASE_SECRET_KEY;
const funderSecret = process.env.LOCAL_VALIDATOR_FUNDER_SECRET_BASE64;
function assertLoopbackHttp(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${label} must be a valid loopback URL.`); }
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "::1"].includes(url.hostname)) throw new Error(`${label} must use an HTTP loopback endpoint.`);
}
assertLoopbackHttp(baseUrl, "Local application URL");
assertLoopbackHttp(rpcUrl, "Local validator URL");
if (!dbUrl || !anonKey || !serviceKey || !funderSecret) throw new Error("Local-only Supabase environment is unavailable.");
assertLoopbackHttp(dbUrl, "Local Supabase URL");
const admin = createClient(dbUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const connection = new Connection(rpcUrl, "confirmed");
const pass = (label) => console.log(`PASS ${label}`);
const check = (condition, message) => { if (!condition) throw new Error(message); };

async function createSyntheticUser(role) {
  const suffix = randomBytes(8).toString("hex");
  const email = `proof-${role}-${suffix}@example.invalid`;
  const password = randomBytes(24).toString("base64url") + "aA1!";
  const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { role, full_name: `Local ${role}` } });
  if (createError || !created.user) throw new Error(`Synthetic ${role} account could not be created.`);
  const userClient = createClient(dbUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: signedIn, error: loginError } = await userClient.auth.signInWithPassword({ email, password });
  if (loginError || !signedIn.session) throw new Error(`Synthetic ${role} account could not sign in.`);
  const jar = new Map();
  const serverClient = createServerClient(dbUrl, anonKey, { cookies: {
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    setAll: (cookies) => cookies.forEach(({ name, value }) => jar.set(name, value)),
  } });
  const { error: sessionError } = await serverClient.auth.setSession(signedIn.session);
  if (sessionError || jar.size === 0) throw new Error(`Synthetic ${role} request session could not be prepared.`);
  await userClient.auth.setSession(signedIn.session);
  return { id: created.user.id, client: userClient, cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; ") };
}

async function api(path, cookie, payload) {
  const response = await fetch(`${baseUrl}${path}`, { method: "POST", headers: { origin: baseUrl, "content-type": "application/json", cookie }, body: JSON.stringify(payload) });
  const body = await response.json();
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}: ${body.error ?? "request failed"}`);
  return body;
}

async function expectStatus(path, cookie, payload, expectedStatus, label) {
  const response = await fetch(`${baseUrl}${path}`, { method: "POST", headers: { origin: baseUrl, "content-type": "application/json", cookie }, body: JSON.stringify(payload) });
  check(response.status === expectedStatus, `${label} returned HTTP ${response.status}, expected ${expectedStatus}.`);
  pass(label);
}

async function signSend(authorization) {
  const transaction = Transaction.from(Buffer.from(authorization.serializedTransaction, "base64"));
  transaction.sign(clientWallet);
  const signature = await connection.sendRawTransaction(transaction.serialize(), { maxRetries: 3 });
  const confirmation = await connection.confirmTransaction({
    signature,
    blockhash: transaction.recentBlockhash,
    lastValidBlockHeight: authorization.lastValidBlockHeight,
  }, "finalized");
  check(!confirmation.value.err, "Local validator rejected the authorized transaction.");
  return signature;
}

const clientUser = await createSyntheticUser("client");
const freelancerUser = await createSyntheticUser("freelancer");
const clientWallet = Keypair.generate();
const freelancerWallet = Keypair.generate();
const funder = Keypair.fromSecretKey(Buffer.from(funderSecret, "base64"));
const funderBalance = await connection.getBalance(funder.publicKey, "finalized");
check(funderBalance >= 200_000_000, "Local validator's disposable test funder does not have enough SOL.");
const transferBlockhash = await connection.getLatestBlockhash("finalized");
const fundingTransaction = new Transaction({ feePayer: funder.publicKey, recentBlockhash: transferBlockhash.blockhash })
  .add(SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: clientWallet.publicKey, lamports: 100_000_000 }))
  .add(SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: freelancerWallet.publicKey, lamports: 100_000_000 }));
fundingTransaction.sign(funder);
const fundingSignature = await connection.sendRawTransaction(fundingTransaction.serialize(), { maxRetries: 3 });
await connection.confirmTransaction({ signature: fundingSignature, ...transferBlockhash }, "finalized");
pass("created disposable local Auth users and funded validator-only wallets");

for (const [user, wallet] of [[clientUser, clientWallet], [freelancerUser, freelancerWallet]]) {
  const wrongSigner = Keypair.generate();
  const invalidChallenge = await api("/api/wallet/challenge", user.cookie, { walletAddress: wallet.publicKey.toBase58() });
  const invalidSignature = nacl.sign.detached(new TextEncoder().encode(invalidChallenge.message), wrongSigner.secretKey);
  await expectStatus("/api/wallet/verify", user.cookie, { challengeId: invalidChallenge.challengeId, signature: Buffer.from(invalidSignature).toString("base64") }, 401,
    "rejected a wallet challenge signed by the wrong local key");
  const challenge = await api("/api/wallet/challenge", user.cookie, { walletAddress: wallet.publicKey.toBase58() });
  const signature = nacl.sign.detached(new TextEncoder().encode(challenge.message), wallet.secretKey);
  const verified = await api("/api/wallet/verify", user.cookie, { challengeId: challenge.challengeId, signature: Buffer.from(signature).toString("base64") });
  check(verified.status === "verified", "Synthetic local wallet verification did not complete.");
}
pass("verified both synthetic wallet identities through application challenge APIs");

const { data: projectId, error: projectError } = await clientUser.client.rpc("create_project_with_milestones", {
  p_title: `Local escrow e2e ${randomBytes(4).toString("hex")}`, p_description: "Disposable local validator reconciliation test.", p_budget_amount: 0.02,
  p_deadline: "2027-01-15", p_required_skills: [], p_status: "open",
  p_milestones: [{ title: "Local milestone", description: "Synthetic validation", amount: 0.01, due_date: "2027-01-15" }],
});
if (projectError || !projectId) throw new Error("Disposable local project creation failed.");
const { data: invitationId, error: inviteError } = await clientUser.client.rpc("send_project_invitation", { p_project_id: projectId, p_freelancer_id: freelancerUser.id, p_message: "Local e2e assignment" });
if (inviteError || !invitationId) throw new Error("Local project assignment invitation failed.");
const { error: acceptError } = await freelancerUser.client.rpc("respond_project_invitation", { p_invitation_id: invitationId, p_decision: "accept" });
if (acceptError) throw new Error("Synthetic Freelancer could not accept the local assignment.");
const { data: milestoneRows, error: milestoneReadError } = await admin.from("project_milestones").select("id").eq("project_id", projectId).order("sequence_number");
if (milestoneReadError || !milestoneRows?.[0]) throw new Error("Synthetic project milestone could not be loaded.");
const milestoneId = milestoneRows[0].id;
pass("created and assigned a disposable authenticated project through workflow RPCs");

let tx = await api("/api/escrow/initialize", clientUser.cookie, { projectId });
const malformedInitialization = Transaction.from(Buffer.from(tx.serializedTransaction, "base64"));
const escrowInstruction = malformedInitialization.instructions.find(instruction => instruction.programId.toBase58() === "9g9oKTmG9QdeEPgmHGKkjm6RW1vt5Bc1uvAzqDH79suE");
check(escrowInstruction, "Initialization authorization did not contain the escrow instruction.");
escrowInstruction.keys[2] = { ...escrowInstruction.keys[2], pubkey: Keypair.generate().publicKey };
malformedInitialization.sign(clientWallet);
let malformedRejected = false;
try {
  await connection.sendRawTransaction(malformedInitialization.serialize(), { maxRetries: 1 });
} catch {
  malformedRejected = true;
}
check(malformedRejected, "Local validator accepted a transaction targeting an incorrect escrow PDA.");
const expectedEscrowAddress = new (await import("@solana/web3.js")).PublicKey(tx.escrowAddress);
check(!(await connection.getAccountInfo(expectedEscrowAddress, "confirmed")), "Rejected initialization unexpectedly created the expected escrow account.");
pass("rejected an initialization transaction with an incorrect escrow account and preserved chain state");
let chainSignature = await signSend(tx);
let reconciliation = await api("/api/escrow/reconcile", clientUser.cookie, { projectId, signature: chainSignature });
check(reconciliation.reconciled && reconciliation.transactionType === "initialization", "Initialization was not reconciled.");
const retry = await api("/api/escrow/reconcile", clientUser.cookie, { projectId, signature: chainSignature });
check(retry.reconciled && retry.transactionId === reconciliation.transactionId, "Idempotent initialization reconciliation failed.");
pass("initialized escrow, finalized it locally, and verified idempotent reconciliation");
await expectStatus("/api/escrow/initialize", clientUser.cookie, { projectId }, 409, "rejected duplicate escrow initialization");
await expectStatus("/api/escrow/deposit-authorization", clientUser.cookie, { projectId, amountLamports: "0" }, 400, "rejected a zero-value funding request");
await expectStatus("/api/escrow/deposit-authorization", clientUser.cookie, { projectId, amountLamports: "10000001" }, 409, "rejected funding above the remaining allocation");

tx = await api("/api/escrow/deposit-authorization", clientUser.cookie, { projectId, amountLamports: "10000000" });
chainSignature = await signSend(tx);
reconciliation = await api("/api/escrow/reconcile", clientUser.cookie, { projectId, signature: chainSignature });
check(reconciliation.reconciled && reconciliation.transactionType === "deposit", "Deposit was not reconciled.");
pass("deposited a synthetic allocation to the local validator and reconciled accounting");
await expectStatus("/api/escrow/deposit-authorization", clientUser.cookie, { projectId, amountLamports: "1" }, 409, "rejected duplicate funding beyond the remaining allocation");

const { error: startError } = await freelancerUser.client.rpc("start_project_milestone", { p_milestone_id: milestoneId });
if (startError) throw new Error("Local milestone could not be started.");
const { data: submissionId, error: submitError } = await freelancerUser.client.rpc("submit_milestone_deliverable", {
  p_milestone_id: milestoneId, p_note: "Synthetic local validator acceptance test.", p_external_url: null, p_files: [],
});
if (submitError || !submissionId) throw new Error("Local milestone submission failed.");
const advisoryEvaluation = await api("/api/ai/evaluate-deliverable", clientUser.cookie, { submissionId });
check(advisoryEvaluation.evaluation && advisoryEvaluation.notice.includes("advisory") && advisoryEvaluation.notice.includes("does not approve work or authorize payment"),
  "Deterministic deliverable evaluation was unavailable or not labeled advisory-only.");
pass("ran the deterministic advisory evaluation without granting approval or payment authority");
const { error: approveError } = await clientUser.client.rpc("review_milestone_submission", { p_submission_id: submissionId, p_decision: "approve", p_feedback: null });
if (approveError) throw new Error("Client milestone review failed.");
pass("submitted and approved a milestone through authenticated workflow RPCs");

await expectStatus("/api/escrow/release-authorization", freelancerUser.cookie, { projectId, milestoneIndex: 0 }, 403,
  "rejected Freelancer access to Client-only release authorization");
tx = await api("/api/escrow/release-authorization", clientUser.cookie, { projectId, milestoneIndex: 0 });
const freelancerBalanceBefore = await connection.getBalance(freelancerWallet.publicKey, "finalized");
chainSignature = await signSend(tx);
reconciliation = await api("/api/escrow/reconcile", clientUser.cookie, { projectId, signature: chainSignature });
check(reconciliation.reconciled && reconciliation.transactionType === "release", "Release was not reconciled.");
const freelancerBalanceAfter = await connection.getBalance(freelancerWallet.publicKey, "finalized");
check(freelancerBalanceAfter - freelancerBalanceBefore === 10_000_000, "Finalized Freelancer balance delta did not match the milestone allocation.");
const finalStatus = await api("/api/escrow/status", clientUser.cookie, { projectId });
check(finalStatus.state === "finalized" && finalStatus.escrow.totalReleasedLamports === "10000000", "Final database and chain snapshot did not agree.");
const forbidden = await fetch(`${baseUrl}/api/escrow/initialize`, { method: "POST", headers: { origin: baseUrl, "content-type": "application/json", cookie: freelancerUser.cookie }, body: JSON.stringify({ projectId }) });
check(forbidden.status === 403, "Freelancer unexpectedly obtained Client-only escrow initialization.");
pass("released approved milestone locally and reconciled finalized chain/database snapshots");
pass("Client-only route rejected the Freelancer identity");
const replayedRelease = Transaction.from(Buffer.from(tx.serializedTransaction, "base64"));
const replayBlockhash = await connection.getLatestBlockhash("confirmed");
replayedRelease.recentBlockhash = replayBlockhash.blockhash;
replayedRelease.sign(clientWallet);
let replayRejected = false;
try {
  const replaySignature = await connection.sendRawTransaction(replayedRelease.serialize(), { maxRetries: 1 });
  const replayConfirmation = await connection.confirmTransaction({ signature: replaySignature, ...replayBlockhash }, "finalized");
  replayRejected = Boolean(replayConfirmation.value.err);
} catch {
  replayRejected = true;
}
check(replayRejected, "Local validator accepted a replayed release authorization.");
check(await connection.getBalance(freelancerWallet.publicKey, "finalized") === freelancerBalanceAfter, "Rejected release replay changed the Freelancer balance.");
pass("rejected replay of the release authorization without changing the settled balance");
console.log("RESULT Local isolated end-to-end escrow flow passed; no remote database or chain was used.");
