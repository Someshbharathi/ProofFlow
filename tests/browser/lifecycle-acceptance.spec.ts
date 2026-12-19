import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { initializeBrowserProject } from "./browser-project";

const baseURL = "http://localhost:3111";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;

test("Phase 4 browser lifecycle finalizes payment, refund, rent return and replay checks", async ({ browser }) => {
  test.setTimeout(12 * 60 * 1000);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { client, freelancer, clientContext, freelancerContext, connection, projectId, projectUrl } =
    await initializeBrowserProject(browser, false, true);
  const clientPanel = client.getByRole("region", { name: "Local escrow lifecycle" });
  const freelancerPanel = freelancer.getByRole("region", { name: "Local escrow lifecycle" });
  async function waitForRevision(page: typeof client, revision: number) {
    await expect(page.getByText(new RegExp(`revision ${revision}\\b`))).toBeVisible({ timeout: 90_000 });
    await expect.poll(async () => {
      const result = await admin.from("lifecycle_receipts").select("revision").eq("project_id", projectId);
      if (result.error) throw new Error("Local lifecycle receipt query failed.");
      return result.data?.length ?? 0;
    }, { timeout: 30_000 }).toBe(revision);
  }
  try {
    await clientPanel.getByRole("button", { name: "Open agreement" }).click();
    await waitForRevision(client, 1);

    await freelancer.goto(`${baseURL}/freelancer/dashboard/projects/${projectId}`);
    await expect(freelancerPanel.getByText(/revision 1\b/)).toBeVisible();
    const denied = await freelancer.evaluate(async id => {
      const response = await fetch("/api/escrow/lifecycle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId: id, action: "deposit", index: 0, revision: "1" }),
      });
      return response.status;
    }, projectId);
    expect(denied).toBe(409);
    await freelancerPanel.getByRole("button", { name: "Accept terms" }).click();
    await waitForRevision(freelancer, 2);
    for (const page of [client, freelancer]) {
      await page.setViewportSize({ width: 390, height: 844 });
      const widths = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
      expect(widths.content, "the escrow workflow must fit a 390px mobile viewport without horizontal scrolling").toBeLessThanOrEqual(widths.viewport);
      await page.setViewportSize({ width: 1280, height: 800 });
    }

    await client.goto(projectUrl);
    await clientPanel.getByRole("button", { name: /Fund remaining milestones/ }).click();
    await waitForRevision(client, 3);

    await freelancer.goto(`${baseURL}/freelancer/dashboard/milestones`);
    await freelancer.getByRole("button", { name: "Start milestone" }).first().click();
    await freelancer.getByLabel("Completion note").fill("Completed the accessible launch page and verified keyboard navigation.");
    await freelancer.getByRole("button", { name: "Submit for review" }).click();
    await expect(freelancer.getByText("Submitted · awaiting Client review")).toBeVisible();
    await client.goto(`${baseURL}/client/dashboard/milestones`);
    await client.getByRole("button", { name: "Approve milestone" }).first().click();
    await expect(client.getByText("Nothing awaiting review")).toBeVisible();

    await client.goto(projectUrl);
    await clientPanel.getByRole("button", { name: /Pay approved milestone/ }).click();
    await waitForRevision(client, 4);
    await expect(clientPanel.getByText("Outstanding 10000000 lamports · released 10000000 · refunded 0 · surplus 0")).toBeVisible();

    await clientPanel.getByRole("button", { name: /Propose cancellation/ }).click();
    await waitForRevision(client, 5);
    await freelancer.goto(`${baseURL}/freelancer/dashboard/projects/${projectId}`);
    await freelancerPanel.getByRole("button", { name: /Confirm cancellation and refund Client/ }).click();
    await waitForRevision(freelancer, 6);
    await expect(freelancerPanel.getByText("Outstanding 0 lamports · released 10000000 · refunded 10000000 · surplus 0")).toBeVisible();

    await client.goto(projectUrl);
    await clientPanel.getByRole("button", { name: /Close vault and return Client rent/ }).click();
    await waitForRevision(client, 7);

    const { data: receipts, error } = await admin.from("lifecycle_receipts")
      .select("revision,signature,finalized_slot,operation,total,deposited,released,refunded,rent_reserved,rent_returned")
      .eq("project_id", projectId).order("revision");
    expect(error).toBeNull();
    expect(receipts?.map(row => [row.revision, row.operation])).toEqual([
      [1, "open"], [2, "accept"], [3, "deposit"], [4, "release"], [5, "propose"], [6, "confirm"], [7, "close"],
    ]);
    const closed = receipts!.at(-1)!;
    expect([String(closed.total), String(closed.deposited), String(closed.released), String(closed.refunded)])
      .toEqual(["20000000", "20000000", "10000000", "10000000"]);
    expect(String(closed.rent_returned)).toBe(String(closed.rent_reserved));
    expect(receipts!.every(row => row.finalized_slot > 0)).toBe(true);
    const statuses = await connection.getSignatureStatuses(receipts!.map(row => row.signature), { searchTransactionHistory: true });
    expect(statuses.value).toHaveLength(7);
    expect(statuses.value.every(status => status?.confirmationStatus === "finalized" && status.err === null)).toBe(true);

    const replay = async (signature: string) => client.evaluate(async ({ id, signature }) => {
      const response = await fetch("/api/escrow/lifecycle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId: id, signature }),
      });
      return response.status;
    }, { id: projectId, signature });
    expect(await replay(closed.signature)).toBe(200);
    expect(await replay(receipts![0].signature)).toBe(409);
    const afterReplay = await admin.from("lifecycle_receipts").select("revision").eq("project_id", projectId);
    expect(afterReplay.error).toBeNull();
    expect(afterReplay.data).toHaveLength(7);
  } finally {
    await Promise.all([clientContext.close(), freelancerContext.close()]);
  }
});
