import { signInFixture } from "./synthetic-session";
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
    await signInFixture(context, admin, project.client_id);
    await page.goto(`${baseURL}/client/dashboard/projects/${project.id}`);
    await expect(page.getByRole("heading", { name: "Transaction finalized" })).toBeVisible();
    await expect(page.getByText("The finalized chain state matches the reconciled database accounting.")).toBeVisible();
    await expect(page.getByText("Released: 10000000 lamports")).toBeVisible();
    await expect(page.getByText("Project budget and milestone amounts are planning records. Client-authorized escrow deposits and payment releases are tracked separately from project approval.")).toBeVisible();
    await expect(page.getByText("planned allocation")).toBeVisible();
    await expect(page.getByText("This project record is not an escrow. No SOL has been deposited, reserved or transferred.")).toHaveCount(0);
    await page.screenshot({ path: "test-results/finalized-escrow-mobile.png", fullPage: true });
    for (const width of [390, 320, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.getByText("Released: 10000000 lamports")).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        { message: `Payment status should fit a ${width}px viewport` }).toBe(true);
    }
  } finally {
    await context.close();
  }
});
