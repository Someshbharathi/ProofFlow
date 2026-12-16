import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const baseURL = "http://localhost:3111";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;

test("shows reconciled payment status without stale unfunded project copy", async ({ browser }) => {
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const projects = await admin.from("projects").select("id,client_id,status,title").like("title", "Browser escrow acceptance %");
  expect(projects.error).toBeNull();
  const projectIds = projects.data?.map(project => project.id) ?? [];
  const escrows = projectIds.length
    ? await admin.from("project_escrows").select("project_id,lifecycle_status,total_released_lamports").in("project_id", projectIds)
    : { data: [], error: null };
  expect(escrows.error).toBeNull();
  const completedEscrow = escrows.data?.find(row => row.lifecycle_status === "completed" && String(row.total_released_lamports) === "10000000");
  test.skip(!completedEscrow, "There is no fully released synthetic browser project available for read-only UI verification.");
  if (!completedEscrow) return;
  const project = projects.data?.find(row => row.id === completedEscrow.project_id);
  if (!project) throw new Error("The completed synthetic project is unavailable.");

  const userResult = await admin.auth.admin.getUserById(project.client_id);
  if (userResult.error || !userResult.data.user?.email) throw new Error("The synthetic Client account for payment UI verification is unavailable.");
  const temporaryPassword = `${randomBytes(32).toString("base64url")}Aa1!`;
  const passwordUpdate = await admin.auth.admin.updateUserById(project.client_id, { password: temporaryPassword });
  if (passwordUpdate.error) throw new Error("The synthetic Client could not be prepared for read-only UI verification.");

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if ([new URL(baseURL).origin, new URL(supabaseUrl).origin].includes(url.origin)) {
      await route.continue();
      return;
    }
    await route.abort("blockedbyclient");
  });
  try {
    await page.goto(`${baseURL}/login`);
    await page.getByLabel("Email address").fill(userResult.data.user.email);
    await page.getByLabel("Password", { exact: true }).fill(temporaryPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/client\/dashboard$/);
    await page.goto(`${baseURL}/client/dashboard/projects/${project.id}`);
    await expect(page.getByRole("heading", { name: "Transaction finalized" })).toBeVisible();
    await expect(page.getByText("The finalized chain state matches the reconciled database accounting.")).toBeVisible();
    await expect(page.getByText("Released: 10000000 lamports")).toBeVisible();
    await expect(page.getByText("Project budget and milestone amounts are planning records. Client-authorized escrow deposits and payment releases are tracked separately from project approval.")).toBeVisible();
    await expect(page.getByText("planned allocation")).toBeVisible();
    await expect(page.getByText("This project record is not an escrow. No SOL has been deposited, reserved or transferred.")).toHaveCount(0);
    const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(horizontalOverflow, "the completed escrow view should fit a 390px mobile viewport").toBe(false);
    await page.screenshot({ path: "test-results/finalized-escrow-mobile.png", fullPage: true });
  } finally {
    await context.close();
  }
});
