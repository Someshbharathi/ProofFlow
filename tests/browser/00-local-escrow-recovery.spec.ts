import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Connection, PublicKey } from "@solana/web3.js";
import { expect, test } from "@playwright/test";
import { decodeEscrowAccount, deriveProjectEscrowAddress, ESCROW_PROGRAM_ID } from "../../src/lib/escrow/chain.ts";
import { projectUuidDigest } from "../../src/lib/escrow/attestation.ts";

const baseURL = "http://localhost:3111";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;

test("reconciles a previously confirmed synthetic local initialization after browser restart", async ({ browser }) => {
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const connection = new Connection(process.env.PROOFFLOW_ESCROW_RPC_URL!, "finalized");
  const projectsResult = await admin.from("projects").select("id,client_id,status").like("title", "Browser escrow acceptance %");
  expect(projectsResult.error).toBeNull();

  const projectIds = projectsResult.data?.map(project => project.id) ?? [];
  const existingEscrows = projectIds.length
    ? await admin.from("project_escrows").select("project_id").in("project_id", projectIds)
    : { data: [], error: null };
  expect(existingEscrows.error).toBeNull();
  const escrowedIds = new Set(existingEscrows.data?.map(row => row.project_id) ?? []);
  let recoverable: { id: string; client_id: string; signature: string } | null = null;

  for (const project of projectsResult.data ?? []) {
    if (escrowedIds.has(project.id) || project.status !== "in_progress") continue;
    const digest = projectUuidDigest(project.id);
    const [escrowAddress] = deriveProjectEscrowAddress(digest);
    const account = await connection.getAccountInfo(escrowAddress, "finalized");
    if (!account) continue;
    if (!account.owner.equals(ESCROW_PROGRAM_ID)) throw new Error("A synthetic project escrow PDA has an unexpected owner.");
    const state = decodeEscrowAccount(account.data);
    if (!Buffer.from(state.projectId).equals(Buffer.from(digest)) || state.status !== "initialized" || state.depositedAmount !== BigInt(0) || state.releasedAmount !== BigInt(0)) {
      throw new Error("The synthetic orphaned escrow is not an unfunded initialized account.");
    }
    const signatures = await connection.getSignaturesForAddress(escrowAddress, { limit: 10 }, "finalized");
    const signatureStatus = await connection.getSignatureStatuses(signatures.map(row => row.signature), { searchTransactionHistory: true });
    const finalizedSignature = signatures.find((row, index) => row.err === null && signatureStatus.value[index]?.confirmationStatus === "finalized");
    if (!finalizedSignature) continue;
    recoverable = { id: project.id, client_id: project.client_id, signature: finalizedSignature.signature };
    break;
  }

  test.skip(!recoverable, "There is no finalized, unfunded browser-test escrow initialization awaiting database reconciliation.");
  if (!recoverable) return;

  const userResult = await admin.auth.admin.getUserById(recoverable.client_id);
  if (userResult.error || !userResult.data.user?.email) throw new Error("The synthetic Client account for local escrow recovery is unavailable.");
  const temporaryPassword = `${randomBytes(32).toString("base64url")}Aa1!`;
  const passwordUpdate = await admin.auth.admin.updateUserById(recoverable.client_id, { password: temporaryPassword });
  if (passwordUpdate.error) throw new Error("The synthetic Client could not be prepared for local recovery.");

  const context = await browser.newContext();
  const page = await context.newPage();
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if ([new URL(baseURL).origin, new URL(supabaseUrl).origin, new URL(process.env.PROOFFLOW_ESCROW_RPC_URL!).origin].includes(url.origin)) {
      await route.continue();
      return;
    }
    if (url.hostname === "api.devnet.solana.com") {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Devnet access is blocked during local acceptance." }) });
      return;
    }
    await route.abort("blockedbyclient");
  });
  await page.addInitScript(({ projectId, signature }) => {
    sessionStorage.setItem(`proofflow.local-escrow.signature.${projectId}`, signature);
  }, { projectId: recoverable.id, signature: recoverable.signature });

  try {
    await page.goto(`${baseURL}/login`);
    await page.getByLabel("Email address").fill(userResult.data.user.email);
    await page.getByLabel("Password", { exact: true }).fill(temporaryPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/client\/dashboard$/);
    await page.goto(`${baseURL}/client/dashboard/projects/${recoverable.id}`);
    await expect(page.getByLabel("Escrow status").getByRole("heading", { name: "Transaction confirmed" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Initialize local escrow" })).toBeDisabled();
    await page.getByRole("button", { name: "Retry reconciliation" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Transaction finalized and reconciled with the local database." })).toBeVisible({ timeout: 30_000 });

    const escrowResult = await admin.from("project_escrows").select("id,lifecycle_status,total_allocated_lamports,total_deposited_lamports,total_released_lamports").eq("project_id", recoverable.id).single();
    expect(escrowResult.error).toBeNull();
    expect(escrowResult.data?.lifecycle_status).toBe("initialized");
    expect(String(escrowResult.data?.total_allocated_lamports)).toBe("10000000");
    expect(String(escrowResult.data?.total_deposited_lamports)).toBe("0");
    expect(String(escrowResult.data?.total_released_lamports)).toBe("0");
    const transactions = await admin.from("project_escrow_transactions").select("transaction_type,confirmation_status,finalized_at").eq("escrow_id", escrowResult.data!.id);
    expect(transactions.error).toBeNull();
    expect(transactions.data).toHaveLength(1);
    expect(transactions.data?.[0]).toMatchObject({ transaction_type: "initialization", confirmation_status: "finalized" });
    expect(transactions.data?.[0].finalized_at).not.toBeNull();
    await page.screenshot({ path: "test-results/recovered-local-initialization.png", fullPage: true });
  } finally {
    await context.close();
  }
});
