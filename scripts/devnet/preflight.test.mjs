import assert from "node:assert/strict";
import test from "node:test";
import { estimatePeakLamports, parseDevnetPreflightConfig } from "./preflight-lib.mjs";

const env = overrides => ({
  PROOFFLOW_DEVNET_RPC_URL: "https://api.devnet.solana.com",
  PROOFFLOW_DEVNET_GENESIS_HASH: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  PROOFFLOW_DEVNET_PROGRAM_ID: "BPFLoaderUpgradeab1e11111111111111111111111",
  PROOFFLOW_DEVNET_FEE_PAYER_PUBLIC_KEY: "11111111111111111111111111111111",
  PROOFFLOW_DEVNET_ELF_PATH: "target/deploy/proofflow_escrow.so",
  ...overrides,
});

test("Devnet preflight accepts only explicit official HTTPS Devnet configuration and a distinct program id", () => {
  const config = parseDevnetPreflightConfig(env({}));
  assert.equal(config.rpc, "https://api.devnet.solana.com/");
  assert.equal(config.programId.toBase58(), "BPFLoaderUpgradeab1e11111111111111111111111");
  assert.throws(() => parseDevnetPreflightConfig(env({ PROOFFLOW_DEVNET_RPC_URL: "http://127.0.0.1:8999" })), /official HTTPS/);
  assert.throws(() => parseDevnetPreflightConfig(env({ PROOFFLOW_DEVNET_RPC_URL: "https://api.devnet.solana.com/?api-key=secret" })), /official HTTPS/);
  assert.throws(() => parseDevnetPreflightConfig(env({ PROOFFLOW_DEVNET_PROGRAM_ID: "9g9oKTmG9QdeEPgmHGKkjm6RW1vt5Bc1uvAzqDH79suE" })), /separate program identity/);
  assert.throws(() => parseDevnetPreflightConfig(env({ PROOFFLOW_DEVNET_GENESIS_HASH: "" })), /five documented/);
});

test("deployment liquidity estimate is bounded and includes temporary buffer rent", () => {
  assert.equal(estimatePeakLamports({ bufferRent: 10, programDataRent: 20, programRent: 30, feeLamports: 5 }), 110);
  assert.throws(() => estimatePeakLamports({ bufferRent: -1, programDataRent: 20, programRent: 30, feeLamports: 5 }), /bounded/);
  assert.throws(() => estimatePeakLamports({ bufferRent: Number.MAX_SAFE_INTEGER, programDataRent: 20, programRent: 30, feeLamports: 5 }), /safe integer/);
});
