import { defineConfig } from "@playwright/test";

process.env.PLAYWRIGHT_BROWSERS_PATH ??= "0";

const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL",
  "PROOFFLOW_ESCROW_RPC_URL",
  "PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64",
] as const;

if (process.env.PROOFFLOW_BROWSER_ACCEPTANCE !== "1") {
  throw new Error("Set PROOFFLOW_BROWSER_ACCEPTANCE=1 only for an isolated local acceptance run.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Local browser acceptance is disabled in production.");
}
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing local browser acceptance setting: ${name}.`);
  if (name.endsWith("URL")) {
    let url: URL;
    try { url = new URL(process.env[name]!); } catch { throw new Error(`${name} must be a valid loopback URL.`); }
    if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
      throw new Error(`${name} must use HTTP on a loopback host.`);
    }
  }
}

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 8 * 60 * 1000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { outputFolder: "test-results/browser-report", open: "never" }]],
  outputDir: "test-results/browser-artifacts",
  use: {
    baseURL: "http://localhost:3111",
    browserName: "chromium",
    headless: true,
    screenshot: "only-on-failure",
    trace: "off",
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
  },
  webServer: {
    command: "npm.cmd run dev -- --hostname 127.0.0.1 --port 3111",
    url: "http://localhost:3111",
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
