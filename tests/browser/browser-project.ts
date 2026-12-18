import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { Connection, Keypair, LAMPORTS_PER_SOL, Transaction } from "@solana/web3.js";
import nacl from "tweetnacl";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

const baseURL = "http://localhost:3111";
const localRpc = process.env.PROOFFLOW_ESCROW_RPC_URL!;
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;

export async function initializeBrowserProject(browser: Browser, interrupt = false, lifecycleAcceptance = false) {
  const unique = randomBytes(8).toString("hex");
  const projectTitle = `Browser escrow acceptance ${unique}`;
  const clientName = `Local Client ${unique}`;
  const freelancerName = `Local Freelancer ${unique}`;
  const clientEmail = `client-${unique}@example.invalid`;
  const freelancerEmail = `freelancer-${unique}@example.invalid`;
  const password = `${randomBytes(24).toString("base64url")}Aa1!`;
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
    await signup(client, password, "client", clientName, clientEmail);
    await expect(client).toHaveURL(/\/client\/dashboard$/);
    await client.screenshot({ path: "test-results/client-dashboard.png", fullPage: true });
    await logout(client);
    await login(client, password, clientEmail);
    await expect(client).toHaveURL(/\/client\/dashboard$/);

    await signup(freelancer, password, "freelancer", freelancerName, freelancerEmail);
    await expect(freelancer).toHaveURL(/\/freelancer\/dashboard$/);
    await freelancer.screenshot({ path: "test-results/freelancer-dashboard.png", fullPage: true });
    await logout(freelancer);
    await login(freelancer, password, freelancerEmail);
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
    if (lifecycleAcceptance) {
      await client.getByRole("button", { name: "Add milestone" }).click();
      await client.getByLabel("Title", { exact: true }).nth(1).fill("Final delivery");
      await client.getByPlaceholder("What will be delivered? (optional)").nth(1).fill("Hand over the approved source and final assets.");
      await client.getByLabel("Amount (SOL)").nth(1).fill("0.01");
      await client.getByLabel("Due date").nth(1).fill(deadline);
    }
    await client.getByRole("button", { name: "Publish project" }).click();
    await expect(client.getByText("Project saved successfully.")).toBeVisible();
    await client.getByRole("link", { name: "View project" }).click();
    await expect(client.getByRole("heading", { name: projectTitle })).toBeVisible();
    projectUrl = client.url();
    const projectId = new URL(projectUrl).pathname.split("/").at(-1)!;
    await client.getByLabel("Freelancer").selectOption({ label: freelancerName });
    await client.getByRole("button", { name: "Send invitation" }).click();
    await expect(client.getByRole("status")).toContainText("Invitation sent");

    await freelancer.goto(`${baseURL}/freelancer/dashboard/invitations`);
    await expect(freelancer.getByRole("heading", { name: projectTitle })).toBeVisible();
    await freelancer.getByRole("button", { name: "Accept & join" }).click();
    await expect(freelancer.getByText("Response recorded")).toBeVisible();

    await client.reload();
    if (lifecycleAcceptance) {
      await expect(client.getByRole("heading", { name: /Escrow lifecycle/ })).toBeVisible();
      await expect(client.getByRole("status").filter({ hasText: "Finalized status loaded." })).toBeVisible({ timeout: 30_000 });
    } else {
      await expect(client.getByRole("heading", { name: "Local escrow · validator testing" })).toBeVisible();
      await expect(client.getByRole("button", { name: "Initialize local escrow" })).toBeEnabled();
      if (interrupt) await client.route("**/api/escrow/reconcile", route => route.abort("failed"));
      await client.getByRole("button", { name: "Initialize local escrow" }).click();
      await expect(client.getByRole("status").filter({ hasText: interrupt ? "Settlement is unverified" : "awaiting finality" })).toBeVisible({ timeout: 90_000 });
    }
    // Keep credentials inside this fixture. The participant can see the submission,
    // but cannot see the Client's private checks or forge a provider event.
    const verifyHistoryPrivacy = async () => {
      const db = createClient(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await db.auth.signInWithPassword({ email: freelancerEmail, password });
      if (error) throw new Error("Local participant sign-in failed.");
      const submission = await db.from("milestone_submissions").select("id").eq("project_id", projectId).single();
      expect(submission.error).toBeNull();
      const history = await db.from("evaluation_history").select("id").eq("submission_id", submission.data!.id);
      expect(history.error).toBeNull();
      expect(history.data).toEqual([]);
      const forged = await db.from("evaluation_history").insert({ submission_id: submission.data!.id });
      expect(forged.error?.code).toBe("42501");
    };
    return { verifyHistoryPrivacy, client, freelancer, clientContext, freelancerContext, clientWallet, freelancerWallet, connection, projectId, projectTitle, projectUrl, unique };
  } catch (error) {
    await Promise.all([clientContext.close(), freelancerContext.close()]);
    throw error;
  }
}

async function signup(page: Page, password: string, role: "client" | "freelancer", name: string, email: string) {
  await page.goto(`${baseURL}/signup`);
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: role, exact: true }).click();
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
}

async function login(page: Page, password: string, email: string) {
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

export async function blockNonLocalRequests(context: BrowserContext) {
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
