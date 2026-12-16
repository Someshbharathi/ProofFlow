import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Connection, Keypair, LAMPORTS_PER_SOL, Transaction } from "@solana/web3.js";
import nacl from "tweetnacl";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const baseURL = "http://localhost:3111";
const localRpc = process.env.PROOFFLOW_ESCROW_RPC_URL!;
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const serviceKey = process.env.SUPABASE_SECRET_KEY!;
const unique = randomBytes(8).toString("hex");
const projectTitle = `Browser escrow acceptance ${unique}`;
const clientName = `Local Client ${unique}`;
const freelancerName = `Local Freelancer ${unique}`;
const clientEmail = `client-${unique}@example.invalid`;
const freelancerEmail = `freelancer-${unique}@example.invalid`;
const password = `${randomBytes(24).toString("base64url")}Aa1!`;

test("loopback same-origin wallet requests pass origin validation", async ({ page }) => {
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
  const clientWallet = Keypair.generate();
  const freelancerWallet = Keypair.generate();
  const connection = new Connection(localRpc, "finalized");
  for (const wallet of [clientWallet, freelancerWallet]) {
    const signature = await connection.requestAirdrop(wallet.publicKey, LAMPORTS_PER_SOL / 2);
    const confirmation = await connection.confirmTransaction(signature, "finalized");
    expect(confirmation.value.err, "the disposable local validator must fund each test wallet").toBeNull();
  }

  const clientContext = await browser.newContext();
  const freelancerContext = await browser.newContext();
  const client = await clientContext.newPage();
  const freelancer = await freelancerContext.newPage();
  let projectUrl: string;
  await installLocalTestWallet(clientContext, clientWallet);
  await installLocalTestWallet(freelancerContext, freelancerWallet);
  await blockNonLocalRequests(clientContext);
  await blockNonLocalRequests(freelancerContext);

  try {
    await signup(client, "client", clientName, clientEmail);
    await expect(client).toHaveURL(/\/client\/dashboard$/);
    await client.screenshot({ path: "test-results/client-dashboard.png", fullPage: true });
    await logout(client);
    await login(client, clientEmail);
    await expect(client).toHaveURL(/\/client\/dashboard$/);

    await signup(freelancer, "freelancer", freelancerName, freelancerEmail);
    await expect(freelancer).toHaveURL(/\/freelancer\/dashboard$/);
    await freelancer.screenshot({ path: "test-results/freelancer-dashboard.png", fullPage: true });
    await logout(freelancer);
    await login(freelancer, freelancerEmail);
    await expect(freelancer).toHaveURL(/\/freelancer\/dashboard$/);

    await connectAndVerifyWallet(client, clientWallet.publicKey.toBase58());
    await connectAndVerifyWallet(freelancer, freelancerWallet.publicKey.toBase58());

    const deadline = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await client.goto(`${baseURL}/client/dashboard/create-project`);
    await client.getByLabel("Project title").fill(projectTitle);
    await client.getByPlaceholder("Describe the goals, deliverables, and expectations for this project.").fill("Create an accessible product launch page for a local ceramics studio. Include a clear hero, product highlights, mobile layout, keyboard navigation, and a simple contact section.");
    await client.getByLabel("Budget (SOL)").fill("0.02");
    await client.getByLabel("Deadline").fill(deadline);
    await client.getByLabel("Required skills").fill("responsive design, accessibility, React");
    await client.getByLabel("Title", { exact: true }).fill("Accessible responsive launch page");
    await client.getByPlaceholder("What will be delivered? (optional)").fill("Build a responsive mobile page with keyboard navigation, visible focus states, product highlights, and a contact section.");
    await client.getByLabel("Amount (SOL)").fill("0.01");
    await client.getByLabel("Due date").fill(deadline);
    await client.getByRole("button", { name: "Publish project" }).click();
    await expect(client.getByText("Project saved successfully.")).toBeVisible();
    await client.getByRole("link", { name: "View project" }).click();
    await expect(client.getByRole("heading", { name: projectTitle })).toBeVisible();
    projectUrl = client.url();
    await client.getByLabel("Freelancer").selectOption({ label: freelancerName });
    await client.getByRole("button", { name: "Send invitation" }).click();
    await expect(client.getByRole("status")).toContainText("Invitation sent");

    await freelancer.goto(`${baseURL}/freelancer/dashboard/invitations`);
    await expect(freelancer.getByRole("heading", { name: projectTitle })).toBeVisible();
    await freelancer.getByRole("button", { name: "Accept & join" }).click();
    await expect(freelancer.getByText("Response recorded")).toBeVisible();

    await client.reload();
    await expect(client.getByRole("heading", { name: "Local escrow · validator testing" })).toBeVisible();
    await expect(client.getByRole("button", { name: "Initialize local escrow" })).toBeEnabled();
    await client.getByRole("button", { name: "Initialize local escrow" }).click();
    await expect(client.getByRole("status").filter({ hasText: "awaiting finality" })).toBeVisible({ timeout: 90_000 });
    await client.reload();
    await expect(client.getByLabel("Escrow status").getByRole("heading", { name: "Transaction confirmed" })).toBeVisible();
    await expect(client.getByRole("button", { name: "Retry reconciliation" })).toBeVisible();
    await client.screenshot({ path: "test-results/local-transaction-recovery.png", fullPage: true });
    await waitForFinalizedReconciliation(client);
    await client.getByRole("button", { name: /Deposit remaining allocation/ }).click();
    await waitForFinalizedReconciliation(client);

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
    await client.getByRole("button", { name: "Approve milestone" }).click();
    await expect(client.getByText("Nothing awaiting review")).toBeVisible();

    await client.goto(`${baseURL}/client/dashboard/my-projects`);
    await client.goto(projectUrl);
    await expect(client.getByRole("button", { name: "Release approved milestone 1" })).toBeEnabled();
    await client.getByRole("button", { name: "Release approved milestone 1" }).click();
    await waitForFinalizedReconciliation(client);
    await expect(client.getByText("Released: 10000000 lamports")).toBeVisible();
    await expect(client.getByText("Project budget and milestone amounts are planning records. Client-authorized escrow deposits and payment releases are tracked separately from project approval.")).toBeVisible();
    await expect(client.getByText("This project record is not an escrow. No SOL has been deposited, reserved or transferred.")).toHaveCount(0);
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
    const { data: transactions, error: transactionError } = await admin.from("project_escrow_transactions").select("transaction_type,confirmation_status,finalized_at").eq("escrow_id", escrow.id);
    expect(transactionError).toBeNull();
    expect(transactions).toHaveLength(3);
    expect(transactions?.map(row => row.transaction_type).sort()).toEqual(["deposit", "initialization", "release"]);
    expect(transactions?.every(row => row.confirmation_status === "finalized" && row.finalized_at !== null)).toBe(true);
  } finally {
    await clientContext.close();
    await freelancerContext.close();
  }
});

async function signup(page: Page, role: "client" | "freelancer", name: string, email: string) {
  await page.goto(`${baseURL}/signup`);
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: role, exact: true }).click();
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function login(page: Page, email: string) {
  await page.goto(`${baseURL}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function logout(page: Page) {
  await page.getByRole("button", { name: /open .* profile menu/i }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function connectAndVerifyWallet(page: Page, expectedAddress: string) {
  await page.getByRole("button", { name: "Connect Phantom wallet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Connect Phantom" }).click();
  await expect(page.getByRole("dialog").getByText(expectedAddress, { exact: false })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Verify wallet ownership" }).click();
  await expect(page.getByRole("dialog").getByText("ProofFlow confirmed ownership of this wallet.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("dialog").getByRole("alert").filter({ hasText: "Devnet RPC returned HTTP 503" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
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

async function installLocalTestWallet(context: BrowserContext, keypair: Keypair) {
  const address = keypair.publicKey.toBase58();
  await context.exposeBinding("__proofFlowTestWalletSign", async (_source, kind: string, base64: string) => {
    const bytes = Buffer.from(base64, "base64");
    if (kind === "message") return Buffer.from(nacl.sign.detached(bytes, keypair.secretKey)).toString("base64");
    if (kind !== "transaction") throw new Error("Unsupported local wallet signing request.");
    const transaction = Transaction.from(bytes);
    transaction.sign(keypair);
    const signature = transaction.signatures.find(item => item.publicKey.equals(keypair.publicKey))?.signature;
    if (!signature) throw new Error("Local test wallet did not produce its transaction signature.");
    return Buffer.from(signature).toString("base64");
  });
  await context.addInitScript((publicKey: string) => {
    const listeners = new Map<string, Set<(value?: unknown) => void>>();
    const emit = (event: string, value?: unknown) => listeners.get(event)?.forEach(listener => listener(value));
    const key = { toString: () => publicKey };
    const authorizationKey = "proofflow-test-wallet-authorized";
    const authorized = sessionStorage.getItem(authorizationKey) === "1";
    const provider = {
      isPhantom: true,
      isConnected: authorized,
      publicKey: authorized ? key : null as null | { toString: () => string },
      on(event: string, listener: (value?: unknown) => void) { const set = listeners.get(event) ?? new Set(); set.add(listener); listeners.set(event, set); },
      removeListener(event: string, listener: (value?: unknown) => void) { listeners.get(event)?.delete(listener); },
      async connect() { sessionStorage.setItem(authorizationKey, "1"); this.isConnected = true; this.publicKey = key; emit("connect", key); return { publicKey: key }; },
      async disconnect() { sessionStorage.removeItem(authorizationKey); this.isConnected = false; this.publicKey = null; emit("disconnect"); },
      async signMessage(message: Uint8Array) { const encoded = btoa(String.fromCharCode(...message)); const signature = await (window as any).__proofFlowTestWalletSign("message", encoded); return { signature: Uint8Array.from(atob(signature), char => char.charCodeAt(0)), publicKey: key }; },
      async signTransaction(transaction: any) {
        const raw = transaction.serialize({ requireAllSignatures: false, verifySignatures: false });
        const encoded = btoa(String.fromCharCode(...raw));
        const signature = await (window as any).__proofFlowTestWalletSign("transaction", encoded);
        transaction.addSignature(transaction.feePayer, Uint8Array.from(atob(signature), char => char.charCodeAt(0)));
        return transaction;
      },
    };
    (window as any).phantom = { solana: provider };
  }, address);
}

async function blockNonLocalRequests(context: BrowserContext) {
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseURL).origin || url.origin === new URL(localRpc).origin || url.origin === new URL(supabaseUrl).origin) {
      await route.continue();
      return;
    }
    if (url.hostname === "api.devnet.solana.com") {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Devnet is blocked during loopback-only browser acceptance." }) });
      return;
    }
    await route.abort("blockedbyclient");
  });
}
