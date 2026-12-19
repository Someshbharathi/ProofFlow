import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { blockNonLocalRequests, initializeBrowserProject } from "./browser-project";
import { signInFixture } from "./synthetic-session";

const baseURL = "http://localhost:3111";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;

test("reconciles a finalized lifecycle action after browser restart", async ({ browser }) => {
  test.setTimeout(8 * 60 * 1000);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { client, freelancer, clientContext, freelancerContext, connection, projectId } =
    await initializeBrowserProject(browser, false, true);
  let signature: string;
  try {
    await client.route("**/api/escrow/lifecycle", async route => {
      const request = route.request();
      const body = request.method() === "POST" ? request.postDataJSON() as { signature?: unknown } : null;
      if (typeof body?.signature === "string") {
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    await client.getByRole("region", { name: "Local escrow lifecycle" })
      .getByRole("button", { name: "Open agreement" }).click();
    await expect(client.getByRole("status").filter({ hasText: "Finalized receipt check failed. The transaction signature is saved for retry." }))
      .toBeVisible({ timeout: 90_000 });
    signature = await client.evaluate(id => sessionStorage.getItem(`proofflow.local-lifecycle.signature.${id}`) ?? "", projectId);
    expect(signature).toMatch(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/);
  } finally {
    await Promise.all([clientContext.close(), freelancerContext.close()]);
  }

  await expect.poll(async () => (await connection.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0],
    { timeout: 90_000 }).toMatchObject({ confirmationStatus: "finalized", err: null });

  const context = await browser.newContext();
  const page = await context.newPage();
  await blockNonLocalRequests(context);
  try {
    const { data: project, error } = await admin.from("projects").select("client_id").eq("id", projectId).single();
    expect(error).toBeNull();
    if (!project) throw new Error("The synthetic project is unavailable.");
    await signInFixture(context, admin, project.client_id);
    await page.goto(`${baseURL}/client/dashboard/projects/${projectId}`);
    const response = await page.evaluate(async ({ id, signature: txSignature }) => {
      const result = await fetch("/api/escrow/lifecycle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId: id, signature: txSignature }),
      });
      return { status: result.status, body: await result.json() as { indexed?: string } };
    }, { id: projectId, signature });
    expect(response.status).toBe(200);
    expect(response.body.indexed).toBe("1");
    await page.reload();
    await expect(page.getByRole("region", { name: "Local escrow lifecycle" })
      .getByText(/revision 1\b/)).toBeVisible();

    const receipt = await admin.from("lifecycle_receipts")
      .select("revision,signature,operation,finalized_slot").eq("project_id", projectId).single();
    expect(receipt.error).toBeNull();
    expect(receipt.data).toMatchObject({ revision: 1, signature, operation: "open" });
    expect(Number(receipt.data?.finalized_slot)).toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});
