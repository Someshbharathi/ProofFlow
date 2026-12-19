import { signInFixture } from "./synthetic-session";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { Connection } from "@solana/web3.js";
import { addresses, decodeAgreement } from "../../src/lib/escrow/lifecycle.ts";
import { projectUuidDigest } from "../../src/lib/escrow/attestation.ts";

const baseURL = "http://localhost:3111";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;

test("shows a finalized closed lifecycle with exact accounting across mobile layouts", async ({ browser }) => {
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const projects = await admin.from("projects").select("id,client_id,status,title").like("title", "Browser escrow acceptance %");
  expect(projects.error).toBeNull();
  const projectIds = projects.data?.map(project => project.id) ?? [];
  const receipts = projectIds.length
    ? await admin.from("lifecycle_receipts").select("project_id,revision,total,deposited,released,refunded,rent_reserved,rent_returned")
      .in("project_id", projectIds).eq("operation", "close").order("indexed_at", { ascending: false })
    : { data: [], error: null };
  expect(receipts.error).toBeNull();
  const closedReceipt = receipts.data?.find(row => String(row.released) === "10000000" &&
    String(row.refunded) === "10000000" && String(row.rent_reserved) === String(row.rent_returned));
  expect(closedReceipt, "a closed synthetic lifecycle with an exact paid/refunded split must exist").toBeTruthy();
  if (!closedReceipt) throw new Error("The finalized lifecycle receipt is unavailable.");
  const project = projects.data?.find(row => row.id === closedReceipt.project_id);
  if (!project) throw new Error("The completed synthetic project is unavailable.");
  const rpcUrl = process.env.PROOFFLOW_ESCROW_RPC_URL!;
  const rpc = new URL(rpcUrl);
  if (rpc.protocol !== "http:" || !["127.0.0.1", "localhost", "::1"].includes(rpc.hostname)) {
    throw new Error("Responsive acceptance requires the isolated loopback validator.");
  }
  const connection = new Connection(rpcUrl, "finalized");
  const { agreement } = addresses(projectUuidDigest(project.id));
  const account = await connection.getAccountInfo(agreement, "finalized");
  expect(account, "the closed agreement must exist on the local validator").toBeTruthy();
  if (!account) throw new Error("The finalized lifecycle account is missing.");
  const state = decodeAgreement(account.data);
  expect(state.closed).toBe(true);
  expect([state.total,state.deposited,state.released,state.refunded,state.outstanding].map(String))
    .toEqual(["20000000","20000000","10000000","10000000","0"]);
  expect(String(closedReceipt.total)).toBe("20000000");
  expect(String(closedReceipt.deposited)).toBe("20000000");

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
    const lifecycle = page.getByRole("region", { name: "Local escrow lifecycle" });
    await expect(lifecycle.getByText(new RegExp(`revision ${closedReceipt.revision}\\b`))).toBeVisible();
    await expect(lifecycle.getByText("Outstanding 0 lamports · released 10000000 · refunded 10000000 · surplus 0")).toBeVisible();
    await expect(lifecycle.getByText("Milestone 1: released, 10000000/10000000 lamports, 0 votes")).toBeVisible();
    await expect(lifecycle.getByText("Milestone 2: refunded, 10000000/10000000 lamports, 0 votes")).toBeVisible();
    await expect(page.getByText("Project budget and milestone amounts are planning records. Client-authorized escrow deposits and payment releases are tracked separately from project approval.")).toBeVisible();
    await expect(page.getByText("This project record is not an escrow. No SOL has been deposited, reserved or transferred.")).toHaveCount(0);
    await page.screenshot({ path: "test-results/finalized-escrow-mobile.png", fullPage: true });
    for (const width of [390, 320, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(lifecycle.getByText("Outstanding 0 lamports · released 10000000 · refunded 10000000 · surplus 0")).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        { message: `Payment status should fit a ${width}px viewport` }).toBe(true);
    }
  } finally {
    await context.close();
  }
});
