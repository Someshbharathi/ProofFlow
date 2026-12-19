import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { initializeBrowserProject } from "./browser-project";

const baseURL = "http://localhost:3111";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;

test("Phase 5 browser dispute holds principal and requires participant response", async ({ browser }) => {
  test.setTimeout(8 * 60 * 1000);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { client, freelancer, clientContext, freelancerContext, projectId, projectUrl } =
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
    await freelancerPanel.getByRole("button", { name: "Accept terms" }).click();
    await waitForRevision(freelancer, 2);
    await client.goto(projectUrl);
    await clientPanel.getByRole("button", { name: /Fund remaining milestones/ }).click();
    await waitForRevision(client, 3);

    await freelancer.goto(`${baseURL}/freelancer/dashboard/projects/${projectId}`);
    await freelancerPanel.getByLabel("Case summary").fill("The submitted milestone needs clarification against the agreed responsive layout.");
    await freelancerPanel.getByRole("button", { name: "Dispute allocation" }).first().click();
    await waitForRevision(freelancer, 4);
    await expect(freelancerPanel.getByText(/Milestone 1: disputed, 10000000\/10000000 lamports, 0 votes/)).toBeVisible();
    await expect(freelancerPanel.getByText("Outstanding 20000000 lamports · released 0 · refunded 0 · surplus 0")).toBeVisible();

    await client.goto(`${baseURL}/client/dashboard/projects/${projectId}`);
    await clientPanel.getByLabel("Case summary").fill("The Client response is recorded for the independent panel review.");
    await clientPanel.getByRole("button", { name: "Respond to case" }).first().click();
    await waitForRevision(client, 5);
    await expect(clientPanel.getByText(/Milestone 1: disputed, 10000000\/10000000 lamports, 0 votes/)).toBeVisible();
    await expect(clientPanel.getByText("Outstanding 20000000 lamports · released 0 · refunded 0 · surplus 0")).toBeVisible();

    const participantVote = await client.evaluate(async id => {
      const response = await fetch("/api/escrow/lifecycle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId: id, action: "voteRefund", index: 0, revision: "5" }),
      });
      return response.status;
    }, projectId);
    expect(participantVote).toBe(409);

    const { data: receipts, error } = await admin.from("lifecycle_receipts")
      .select("revision,signature,operation,total,deposited,released,refunded,settled_client,settled_freelancer")
      .eq("project_id", projectId).order("revision");
    expect(error).toBeNull();
    expect(receipts?.map(row => [row.revision, row.operation])).toEqual([
      [1, "open"], [2, "accept"], [3, "deposit"], [4, "dispute"], [5, "respond"],
    ]);
    expect(receipts?.map(row => [String(row.deposited), String(row.released), String(row.refunded),
      String(row.settled_client), String(row.settled_freelancer)])).toEqual([
      ["0", "0", "0", "0", "0"],
      ["0", "0", "0", "0", "0"],
      ["20000000", "0", "0", "0", "0"],
      ["20000000", "0", "0", "0", "0"],
      ["20000000", "0", "0", "0", "0"],
    ]);

    const replay = await client.evaluate(async ({ id, signature }) => {
      const response = await fetch("/api/escrow/lifecycle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId: id, signature }),
      });
      return response.status;
    }, { id: projectId, signature: receipts![3].signature });
    expect(replay).toBe(409);
    const unchanged = await admin.from("lifecycle_receipts").select("revision").eq("project_id", projectId);
    expect(unchanged.error).toBeNull();
    expect(unchanged.data).toHaveLength(5);
  } finally {
    await Promise.all([clientContext.close(), freelancerContext.close()]);
  }
});
