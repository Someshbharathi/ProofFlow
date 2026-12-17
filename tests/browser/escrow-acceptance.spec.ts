import { initializeBrowserProject, blockNonLocalRequests } from "./browser-project";
import { writeFileSync } from "node:fs";
import { decodeEscrowAccount, deriveProjectEscrowAddress, ESCROW_PROGRAM_ID } from "../../src/lib/escrow/chain.ts";
import { projectUuidDigest } from "../../src/lib/escrow/attestation.ts";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

const baseURL = "http://localhost:3111";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;

test("loopback same-origin wallet requests pass origin validation", async ({ page }) => {
  await blockNonLocalRequests(page.context());
  await page.goto(baseURL);
  const result = await page.evaluate(async () => {
    const response = await fetch("/api/wallet/challenge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ walletAddress: "11111111111111111111111111111111" }),
    });
    return { status: response.status, body: await response.json() as { error?: string } };
  });
  expect(result.status, result.body.error ?? "same-origin request was rejected").toBe(401);
});

test("local test-wallet client and freelancer journey finalizes and reconciles escrow", async ({ browser }) => {
  test.setTimeout(8 * 60 * 1000);
  const { client, freelancer, clientContext, freelancerContext, clientWallet, freelancerWallet,
    connection, projectId, projectTitle, projectUrl, unique, verifyHistoryPrivacy } = await initializeBrowserProject(browser);
  try {
    await client.reload();
    await expect(client.getByLabel("Escrow status").getByRole("heading", { name: "Transaction confirmed" })).toBeVisible();
    await expect(client.getByRole("button", { name: "Retry reconciliation" })).toBeVisible();
    await expect(client.getByRole("button", { name: "Initialize local escrow" })).toBeDisabled();
    await client.screenshot({ path: "test-results/local-transaction-recovery.png", fullPage: true });
    await waitForFinalizedReconciliation(client);
    await client.getByRole("button", { name: /Deposit remaining allocation/ }).click();
    await waitForFinalizedReconciliation(client);

    await expectReleaseDenied(client, projectId, 409);
    await freelancer.goto(`${baseURL}/freelancer/dashboard/milestones`);
    await expect(freelancer.getByRole("heading", { name: "Accessible responsive launch page" })).toBeVisible();
    await freelancer.getByRole("button", { name: "Start milestone" }).click();
    await expect(freelancer.getByRole("button", { name: "Submit for review" })).toBeVisible();
    await freelancer.getByLabel("Completion note").fill("Implemented a responsive product launch page with product highlights and a contact section. Keyboard navigation works and visible focus states support accessible use.");
    await freelancer.getByRole("button", { name: "Submit for review" }).click();
    await expect(freelancer.getByText("Submitted · awaiting Client review")).toBeVisible();

    await client.goto(`${baseURL}/client/dashboard/milestones`);
    await expect(client.getByRole("heading", { name: "Accessible responsive launch page" })).toBeVisible();
    await client.getByRole("button", { name: "Run checklist" }).click();
    await expect(client.getByText("Local deterministic test provider. This does not approve the submission or authorize payment.")).toBeVisible();
    await client.reload();
    await client.getByText("Your last five checks").click();
    await expect(client.getByText(/Local checklist · \d+\/\d+ covered/)).toBeVisible();
    await verifyHistoryPrivacy();

    await client.getByText("Prepare a dispute note · draft only").click();
    const note = client.getByLabel(/Which requirement is in question/);
    await note.fill("Check the keyboard focus order.");
    await client.getByRole("button", { name: "Clear draft" }).click();
    await expect(note).toHaveValue("");
    const bell = client.getByRole("button", { name: /^Notifications/ });
    await bell.click();
    await expect(client.getByRole("region", { name: "Notifications" })).toBeVisible();
    await client.keyboard.press("Escape");
    await expect(bell).toBeFocused();
    await expectReleaseDenied(client, projectId, 409);
    await client.getByRole("button", { name: "Approve milestone" }).click();
    await expect(client.getByText("Nothing awaiting review")).toBeVisible();

    await expectReleaseDenied(freelancer, projectId, 403);
    await client.goto(`${baseURL}/client/dashboard/my-projects`);
    await client.goto(projectUrl);
    await expect(client.getByRole("button", { name: "Release approved milestone 1" })).toBeEnabled();
    const before = await connection.getBalance(freelancerWallet.publicKey);
    await client.getByRole("button", { name: "Release approved milestone 1" }).click();
    await waitForFinalizedReconciliation(client);
    await expect(client.getByText("Released: 10000000 lamports")).toBeVisible();
    await expect(client.getByText("Project budget and milestone amounts are planning records. Client-authorized escrow deposits and payment releases are tracked separately from project approval.")).toBeVisible();
    await expect(client.getByText("This project record is not an escrow. No SOL has been deposited, reserved or transferred.")).toHaveCount(0);
    await expectReleaseDenied(client, projectId, 409);
    await client.screenshot({ path: "test-results/finalized-escrow.png", fullPage: true });

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: project, error: projectError } = await admin.from("projects").select("id,status").eq("title", projectTitle).single();
    expect(projectError, "local test project must be queryable for reconciliation evidence").toBeNull();
    if (!project) throw new Error("The local test project reconciliation row is missing.");
    expect(project?.status).toBe("in_progress"); // Project workflow status is independent of escrow payment completion.
    const { data: escrow, error: escrowError } = await admin.from("project_escrows").select("id,lifecycle_status,total_allocated_lamports,total_deposited_lamports,total_released_lamports").eq("project_id", project.id).single();
    expect(escrowError).toBeNull();
    if (!escrow) throw new Error("The local escrow reconciliation row is missing.");
    expect(escrow.lifecycle_status).toBe("completed");
    expect(String(escrow.total_allocated_lamports)).toBe("10000000");
    expect(String(escrow.total_deposited_lamports)).toBe("10000000");
    expect(String(escrow.total_released_lamports)).toBe("10000000");
    const { data: escrowMilestone, error: milestoneError } = await admin.from("project_escrow_milestones").select("payment_status,allocated_lamports,funded_lamports,released_lamports").eq("escrow_id", escrow.id).single();
    expect(milestoneError).toBeNull();
    if (!escrowMilestone) throw new Error("The local escrow milestone reconciliation row is missing.");
    expect(escrowMilestone.payment_status).toBe("released");
    expect(String(escrowMilestone.allocated_lamports)).toBe("10000000");
    expect(String(escrowMilestone.funded_lamports)).toBe("10000000");
    expect(String(escrowMilestone.released_lamports)).toBe("10000000");
    const { data: transactions, error: transactionError } = await admin.from("project_escrow_transactions").select("transaction_signature,transaction_type,confirmation_status,finalized_at").eq("escrow_id", escrow.id);
    expect(transactionError).toBeNull();
    expect(transactions).toHaveLength(3);
    expect(transactions?.map(row => row.transaction_type).sort()).toEqual(["deposit", "initialization", "release"]);
    expect(transactions?.every(row => row.confirmation_status === "finalized" && row.finalized_at !== null)).toBe(true);
    const [address] = deriveProjectEscrowAddress(projectUuidDigest(project.id));
    const account = await connection.getAccountInfo(address, "finalized");
    if (!account || !account.owner.equals(ESCROW_PROGRAM_ID)) throw new Error("Missing program-owned escrow.");
    const state = decodeEscrowAccount(account.data);
    expect(state.client.equals(clientWallet.publicKey) && state.freelancer.equals(freelancerWallet.publicKey)).toBe(true);
    expect(state.status).toBe("complete");
    expect([state.totalAmount, state.depositedAmount, state.releasedAmount].map(String)).toEqual(Array(3).fill("10000000"));
    expect(state.milestones.map(m => m.status)).toEqual(["released"]);
    const delta = await connection.getBalance(freelancerWallet.publicKey) - before;
    expect(delta).toBe(10_000_000);
    const signatures = transactions!.map(t => t.transaction_signature);
    expect(new Set(signatures).size).toBe(3);
    const statuses = await connection.getSignatureStatuses(signatures, { searchTransactionHistory: true });
    const receipts = transactions!.map((t, i) => {
      expect(statuses.value[i]).toMatchObject({ confirmationStatus: "finalized", err: null });
      return { action: t.transaction_type, signature: t.transaction_signature, slot: statuses.value[i]!.slot, finalizedAt: t.finalized_at };
    });
    writeFileSync(`test-results/local-receipt-${unique}.json`, JSON.stringify({
      network: "local validator", wallet: "Playwright adapter", evaluation: "deterministic",
      workflow: project.status, escrow: escrow.lifecycle_status, chain: state.status, freelancerDeltaLamports: delta, receipts,
    }, null, 2));
  } finally {
    await clientContext.close();
    await freelancerContext.close();
  }
});

async function expectReleaseDenied(page: Page, projectId: string, expected: 403 | 409) {
  const status = await page.evaluate(async id => {
    const response = await fetch("/api/escrow/release-authorization", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: id, milestoneIndex: 0 }),
    });
    return response.status;
  }, projectId);
  expect(status).toBe(expected);
}

async function waitForFinalizedReconciliation(page: Page) {
  const finalized = page.getByRole("status").filter({ hasText: "finalized and reconciled" });
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (await finalized.count()) return;
    const retry = page.getByRole("button", { name: "Retry reconciliation" });
    if (await retry.isVisible().catch(() => false) && await retry.isEnabled()) {
      await retry.click();
      await page.waitForTimeout(750);
    } else {
      await page.waitForTimeout(500);
    }
  }
  await expect(finalized).toBeVisible({ timeout: 1_000 });
}
