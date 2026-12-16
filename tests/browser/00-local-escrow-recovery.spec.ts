import { blockNonLocalRequests, initializeBrowserProject } from "./browser-project";
import { signInFixture } from "./synthetic-session";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { decodeEscrowAccount, deriveProjectEscrowAddress, ESCROW_PROGRAM_ID } from "../../src/lib/escrow/chain.ts";
import { projectUuidDigest } from "../../src/lib/escrow/attestation.ts";

const baseURL = "http://localhost:3111";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;

test("reconciles a previously confirmed synthetic local initialization after browser restart", async ({ browser }) => {
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { client, clientContext, freelancerContext, connection, projectId } = await initializeBrowserProject(browser, true);
  let signature: string;
  try {
    const saved = await client.evaluate(id => sessionStorage.getItem(`proofflow.local-escrow.signature.${id}`), projectId);
    if (!saved) throw new Error("Missing interrupted transaction signature.");
    signature = saved;
    await expect(client.getByRole("button", { name: "Initialize local escrow" })).toBeDisabled();
  } finally {
    await Promise.all([clientContext.close(), freelancerContext.close()]);
  }

  await expect.poll(async () => {
    const result = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
    return result.value[0];
  }, { timeout: 90_000 }).toMatchObject({ confirmationStatus: "finalized", err: null });
  const digest = projectUuidDigest(projectId);
  const [address] = deriveProjectEscrowAddress(digest);
  const account = await connection.getAccountInfo(address, "finalized");
  if (!account?.owner.equals(ESCROW_PROGRAM_ID)) throw new Error("Missing initialized program account.");
  const state = decodeEscrowAccount(account.data);
  expect(Buffer.from(state.projectId).equals(Buffer.from(digest))).toBe(true);
  expect(state.status).toBe("initialized");
  expect([state.depositedAmount, state.releasedAmount]).toEqual([BigInt(0), BigInt(0)]);
  const project = await admin.from("projects").select("client_id").eq("id", projectId).single();
  expect(project.error).toBeNull();
  const existing = await admin.from("project_escrows").select("id").eq("project_id", projectId).maybeSingle();
  expect(existing.error).toBeNull();
  expect(existing.data).toBeNull();

  const context = await browser.newContext();
  const page = await context.newPage();
  await blockNonLocalRequests(context);
  await page.addInitScript(({ projectId, signature }) => {
    sessionStorage.setItem(`proofflow.local-escrow.signature.${projectId}`, signature);
    sessionStorage.setItem(`proofflow.local-escrow.signature.${projectId}.confirmed`, signature);
  }, { projectId, signature });

  try {
    await signInFixture(context, admin, project.data!.client_id);
    await page.goto(`${baseURL}/client/dashboard/projects/${projectId}`);
    await expect(page.getByLabel("Escrow status").getByRole("heading", { name: "Transaction confirmed" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Initialize local escrow" })).toBeDisabled();
    await page.getByRole("button", { name: "Retry reconciliation" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Transaction finalized and reconciled with the local database." })).toBeVisible({ timeout: 30_000 });

    const escrowResult = await admin.from("project_escrows").select("id,lifecycle_status,total_allocated_lamports,total_deposited_lamports,total_released_lamports").eq("project_id", projectId).single();
    expect(escrowResult.error).toBeNull();
    expect(escrowResult.data?.lifecycle_status).toBe("initialized");
    expect(String(escrowResult.data?.total_allocated_lamports)).toBe("10000000");
    expect(String(escrowResult.data?.total_deposited_lamports)).toBe("0");
    expect(String(escrowResult.data?.total_released_lamports)).toBe("0");
    const transactions = await admin.from("project_escrow_transactions").select("transaction_signature,transaction_type,confirmation_status,finalized_at").eq("escrow_id", escrowResult.data!.id);
    expect(transactions.error).toBeNull();
    expect(transactions.data).toHaveLength(1);
    expect(transactions.data?.[0]).toMatchObject({ transaction_signature: signature, transaction_type: "initialization", confirmation_status: "finalized" });
    expect(transactions.data?.[0].finalized_at).not.toBeNull();
    await page.screenshot({ path: "test-results/recovered-local-initialization.png", fullPage: true });
  } finally {
    await context.close();
  }
});
