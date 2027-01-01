import { initializeBrowserProject, blockNonLocalRequests } from "./browser-project";
import { writeFileSync } from "node:fs";
import { Connection } from "@solana/web3.js";
import { addresses, decodeAgreement } from "../../src/lib/escrow/lifecycle.ts";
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

test("participants stay in their role and reach implemented sections from a fallback page", async ({ browser }) => {
  test.setTimeout(3 * 60 * 1000);
  const { client, freelancer, clientContext, freelancerContext } = await initializeBrowserProject(browser, false, true);
  try {
    const anonymous = await browser.newPage();
    try {
      await anonymous.goto(`${baseURL}/client/dashboard/settings`);
      await expect(anonymous).toHaveURL(/\/login(?:\?|$)/);
    } finally {
      await anonymous.close();
    }

    await client.goto(`${baseURL}/freelancer/dashboard/settings`);
    await expect(client).toHaveURL(`${baseURL}/client/dashboard`);
    const clientTabs = client.getByRole("tablist", { name: "Dashboard workflow" });
    const clientProjectsTab = clientTabs.getByRole("tab", { name: "Projects" });
    await expect(clientProjectsTab).toHaveAttribute("aria-selected", "true");
    await clientProjectsTab.focus();
    await client.keyboard.press("ArrowRight");
    const clientInvitationsTab = clientTabs.getByRole("tab", { name: "Invitations" });
    await expect(clientInvitationsTab).toBeFocused();
    await expect(clientInvitationsTab).toHaveAttribute("aria-selected", "true");
    const clientInvitationsTabId = await clientInvitationsTab.getAttribute("id");
    if (!clientInvitationsTabId) throw new Error("The selected workflow tab has no accessible ID.");
    await expect(client.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", clientInvitationsTabId);
    await client.keyboard.press("Home");
    await expect(clientProjectsTab).toBeFocused();
    await freelancer.goto(`${baseURL}/client/dashboard/settings`);
    await expect(freelancer).toHaveURL(`${baseURL}/freelancer/dashboard`);
    const freelancerTabs = freelancer.getByRole("tablist", { name: "Dashboard workflow" });
    const freelancerApplicationsTab = freelancerTabs.getByRole("tab", { name: "Applications" });
    await freelancerApplicationsTab.focus();
    await freelancer.keyboard.press("End");
    await expect(freelancerTabs.getByRole("tab", { name: "Invitations" })).toBeFocused();

    const network = client.getByRole("button", { name: "Local escrow and Devnet wallet status" });
    await network.click();
    await expect(client.getByText("Local escrow demo")).toBeVisible();
    await expect(client.getByText(/Only finalized reconciled chain state counts as payment/)).toBeVisible();

    await client.goto(`${baseURL}/client/dashboard/settings`);
    await expect(client.getByRole("heading", { name: "Settings" })).toBeVisible();
    await client.getByRole("navigation", { name: "Available dashboard sections" })
      .getByRole("link", { name: "Finalized transactions" }).click();
    await expect(client.getByRole("heading", { level: 1, name: "Finalized escrow transactions" })).toBeVisible();

    await freelancer.goto(`${baseURL}/freelancer/dashboard/ai-assistant`);
    await expect(freelancer.getByRole("heading", { name: "Ai Assistant" })).toBeVisible();
    await freelancer.getByRole("navigation", { name: "Available dashboard sections" })
      .getByRole("link", { name: "Finalized transactions" }).click();
    await expect(freelancer.getByRole("heading", { level: 1, name: "Finalized payments" })).toBeVisible();
  } finally {
    await Promise.all([clientContext.close(), freelancerContext.close()]);
  }
});

test("synthetic client and freelancer complete a finalized milestone payment", async ({ browser }) => {
  test.setTimeout(10 * 60 * 1000);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { client, freelancer, clientContext, freelancerContext, clientWallet, freelancerWallet,
    connection, projectId, projectTitle, projectUrl, unique, verifyHistoryPrivacy } =
    await initializeBrowserProject(browser, false, true);
  const clientPanel = client.getByRole("region", { name: "Local escrow lifecycle" });
  const freelancerPanel = freelancer.getByRole("region", { name: "Local escrow lifecycle" });
  const waitForRevision = async (page: Page, revision: number) => {
    await expect(page.getByText(new RegExp(`revision ${revision}\\b`))).toBeVisible({ timeout: 90_000 });
    await expect.poll(async () => {
      const result = await admin.from("lifecycle_receipts").select("revision").eq("project_id", projectId);
      if (result.error) throw new Error("Local lifecycle receipt query failed.");
      return result.data?.length ?? 0;
    }, { timeout: 30_000 }).toBe(revision);
  };

  try {
    await clientPanel.getByRole("button", { name: "Open agreement" }).click();
    await waitForRevision(client, 1);

    await freelancer.goto(`${baseURL}/freelancer/dashboard/projects/${projectId}`);
    const unauthorizedRelease = await freelancer.evaluate(async id => {
      const response = await fetch("/api/escrow/lifecycle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId: id, action: "release", index: 0, revision: "1" }),
      });
      return response.status;
    }, projectId);
    expect([403,409]).toContain(unauthorizedRelease);
    await freelancerPanel.getByRole("button", { name: "Accept terms" }).click();
    await waitForRevision(freelancer, 2);

    await client.goto(projectUrl);
    await clientPanel.getByRole("button", { name: /Fund remaining milestones/ }).click();
    await waitForRevision(client, 3);
    await expectLifecycleReleaseDenied(client, projectId, "3");

    await freelancer.goto(`${baseURL}/freelancer/dashboard/milestones`);
    await expect(freelancer.getByRole("heading", { name: "Accessible responsive launch page" })).toBeVisible();
    await freelancer.getByRole("button", { name: "Start milestone" }).first().click();
    await expect(freelancer.getByRole("button", { name: "Submit for review" })).toBeVisible();
    await freelancer.getByLabel("Completion note").fill("Implemented a responsive product launch page with product highlights and a contact section. Keyboard navigation works and visible focus states support accessible use.");
    await freelancer.getByRole("button", { name: "Submit for review" }).click();
    await expect(freelancer.getByText("Submitted · awaiting Client review")).toBeVisible();

    await client.goto(`${baseURL}/client/dashboard/milestones`);
    await expect(client.getByRole("heading", { name: "Accessible responsive launch page" })).toBeVisible();
    await client.getByRole("button", { name: "Run checklist" }).first().click();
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
    let listAttempts = 0;
    let readAttempts = 0;
    let returnNotification = false;
    await client.route("**/rest/v1/notifications**", async route => {
      if (route.request().method() === "HEAD") {
        await route.fulfill({ status: 200, headers: { "content-range": "*/0" } });
        return;
      }
      listAttempts += 1;
      if (listAttempts === 1) {
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "temporary test failure" }) });
      } else {
        const rows = returnNotification ? [{ id: "00000000-0000-4000-8000-000000000001", title: "Test update", body: "Test only", kind: "test", created_at: "2027-01-01T00:00:00.000Z", read_at: null }] : [];
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) });
      }
    });
    await client.route("**/rest/v1/rpc/mark_notification_read", async route => {
      readAttempts += 1;
      await route.fulfill(readAttempts === 1
        ? { status: 503, contentType: "application/json", body: JSON.stringify({ message: "temporary test failure" }) }
        : { status: 204 });
    });
    await bell.click();
    await expect(client.getByRole("region", { name: "Notifications" })).toBeVisible();
    await expect(client.getByRole("alert")).toContainText("could not be loaded");
    await client.getByRole("button", { name: "Retry loading notifications" }).click();
    await expect(client.getByText("No notifications yet.")).toBeVisible();
    expect(listAttempts).toBe(2);
    returnNotification = true;
    await bell.click();
    await bell.click();
    const markRead = client.getByRole("button", { name: "Mark Test update as read" });
    await markRead.click();
    await expect(client.getByRole("alert")).toContainText("could not be updated");
    await expect(markRead).toBeEnabled();
    await markRead.click();
    await expect(client.getByRole("button", { name: "Mark Test update as read" })).toHaveCount(0);
    expect(readAttempts).toBe(2);
    await client.unrouteAll({ behavior: "wait" });
    await client.keyboard.press("Escape");
    await expect(bell).toBeFocused();

    // The offline checklist is advisory. Only an explicit Client review may
    // mark the milestone approved, and that approval still does not pay it.
    await client.getByRole("button", { name: "Approve milestone" }).click();
    await expect.poll(async () => {
      const result = await admin.from("project_milestones").select("status,approved_by")
        .eq("project_id", projectId).eq("sequence_number", 1).single();
      if (result.error) throw new Error("Local milestone approval query failed.");
      return result.data?.status === "approved" && result.data?.approved_by !== null;
    }, { timeout: 30_000 }).toBe(true);

    await expectLifecycleReleaseDenied(freelancer, projectId, "3");
    await client.goto(`${baseURL}/client/dashboard/my-projects`);
    await client.goto(projectUrl);
    await expect(clientPanel.getByRole("button", { name: /Pay approved milestone/ })).toBeEnabled();
    const freelancerBeforeRelease = await connection.getBalance(freelancerWallet.publicKey, "finalized");
    await clientPanel.getByRole("button", { name: /Pay approved milestone/ }).click();
    await waitForRevision(client, 4);
    await expect(clientPanel.getByText("Outstanding 10000000 lamports · released 10000000 · refunded 0 · surplus 0")).toBeVisible();
    await expectLifecycleReleaseDenied(client, projectId, "4");
    await client.screenshot({ path: "test-results/finalized-escrow.png", fullPage: true });

    const project = await admin.from("projects").select("id,status").eq("id", projectId).single();
    expect(project.error).toBeNull();
    expect(project.data?.status).toBe("in_progress");
    const receiptResult = await admin.from("lifecycle_receipts")
      .select("revision,signature,finalized_slot,operation,total,deposited,released,refunded,rent_reserved,rent_returned,allocations")
      .eq("project_id", projectId).order("revision");
    expect(receiptResult.error).toBeNull();
    const receipts = receiptResult.data ?? [];
    expect(receipts.map(row => row.operation)).toEqual(["open","accept","deposit","release"]);
    expect(receipts.every(row => Number(row.finalized_slot) > 0)).toBe(true);
    expect(String(receipts.at(-1)?.total)).toBe("20000000");
    expect(String(receipts.at(-1)?.deposited)).toBe("20000000");
    expect(String(receipts.at(-1)?.released)).toBe("10000000");
    expect(String(receipts.at(-1)?.refunded)).toBe("0");
    expect(String(receipts.at(-1)?.rent_returned)).toBe("0");

    await client.goto(`${baseURL}/client/dashboard/transactions`);
    await expect(client.getByRole("heading", { level: 1, name: "Finalized escrow transactions" })).toBeVisible();
    await expect(client.getByText("Escrow deposit")).toBeVisible();
    await expect(client.getByText("−0.02 SOL")).toBeVisible();
    await expect(client.getByText("Milestone payment")).toBeVisible();
    await expect(client.getByText("−0.01 SOL")).toBeVisible();
    await expect(client.getByText("Finalized", { exact: true }).first()).toBeVisible();

    await freelancer.goto(`${baseURL}/freelancer/dashboard/transactions`);
    await expect(freelancer.getByRole("heading", { level: 1, name: "Finalized payments" })).toBeVisible();
    await expect(freelancer.getByText("Milestone payment")).toBeVisible();
    await expect(freelancer.getByText("+0.01 SOL")).toBeVisible();
    await expect(freelancer.getByText("Finalized", { exact: true }).first()).toBeVisible();

    const { agreement } = addresses(projectUuidDigest(projectId));
    const account = await connection.getAccountInfo(agreement, "finalized");
    expect(account).toBeTruthy();
    if (!account) throw new Error("The finalized agreement account is missing.");
    const state = decodeAgreement(account.data);
    expect(state.client.equals(clientWallet.publicKey) && state.freelancer.equals(freelancerWallet.publicKey)).toBe(true);
    expect(state.closed).toBe(false);
    expect([state.total,state.deposited,state.released,state.outstanding].map(String))
      .toEqual(["20000000","20000000","10000000","10000000"]);
    expect(String(await connection.getBalance(freelancerWallet.publicKey, "finalized") - freelancerBeforeRelease))
      .toBe("10000000");
    const signatures = receipts.map(row => row.signature);
    expect(new Set(signatures).size).toBe(4);
    const statuses = await connection.getSignatureStatuses(signatures, { searchTransactionHistory: true });
    expect(statuses.value.every(value => value?.confirmationStatus === "finalized" && value.err === null)).toBe(true);
    writeFileSync(`test-results/local-receipt-${unique}.json`, JSON.stringify({
      network: "disposable local validator", wallet: "Playwright test adapter", evaluation: "deterministic offline checklist",
      workflow: project.data!.status, totalLamports: String(state.total), releasedLamports: String(state.released),
      outstandingLamports: String(state.outstanding), receipts: receipts.map(row => ({
        operation: row.operation, signature: row.signature, slot: row.finalized_slot,
      })),
    }, null, 2));
  } finally {
    await clientContext.close();
    await freelancerContext.close();
  }
});

async function expectLifecycleReleaseDenied(page: Page, projectId: string, revision: string) {
  const status = await page.evaluate(async ({ id, revision }) => {
    const response = await fetch("/api/escrow/lifecycle", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: id, action: "release", index: 0, revision }),
    });
    return response.status;
  }, { id: projectId, revision });
  expect([403,409]).toContain(status);
}
