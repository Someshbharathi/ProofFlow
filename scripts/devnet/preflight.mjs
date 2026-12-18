// Read-only Devnet preparation. This command never signs or submits transactions.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Connection, TransactionMessage } from "@solana/web3.js";
import { estimatePeakLamports, parseDevnetPreflightConfig } from "./preflight-lib.mjs";

const LAMPORTS_PER_SOL = 1_000_000_000;

async function main() {
  const config = parseDevnetPreflightConfig(process.env);
  const elf = await readFile(config.artifactPath);
  if (elf.length === 0 || elf.length > 20 * 1024 * 1024) throw new Error("Program artifact size is outside the expected bound.");
  const connection = new Connection(config.rpc, {
    commitment: "finalized",
    fetchMiddleware: async (url, options, next) => {
      if (new URL(url).origin !== "https://api.devnet.solana.com") throw new Error("Read-only RPC origin changed.");
      return next(url, { ...options, redirect: "error", signal: AbortSignal.timeout(10_000) });
    },
  });
  const [genesis, target, blockhash] = await Promise.all([
    connection.getGenesisHash(),
    connection.getAccountInfo(config.programId, "finalized"),
    connection.getLatestBlockhash("finalized"),
  ]);
  if (genesis !== config.genesis) throw new Error("Devnet genesis does not match the reviewed manifest.");
  if (target) throw new Error("Program ID already exists; stop for separate upgrade review.");
  const [programDataRent, bufferRent, programRent] = await Promise.all([
    connection.getMinimumBalanceForRentExemption(elf.length + 45, "finalized"),
    connection.getMinimumBalanceForRentExemption(elf.length + 37, "finalized"),
    connection.getMinimumBalanceForRentExemption(36, "finalized"),
  ]);
  const message = new TransactionMessage({
    payerKey: config.feePayer,
    recentBlockhash: blockhash.blockhash,
    instructions: [],
  }).compileToV0Message();
  const feeLamports = await connection.getFeeForMessage(message, "finalized");
  if (feeLamports === null) throw new Error("Devnet did not provide a fee estimate.");
  const peakLamports = estimatePeakLamports({ bufferRent, programDataRent, programRent, feeLamports });
  const report = {
    mode: "read-only; no signatures or transactions",
    cluster: "Solana Devnet",
    genesisMatchesManifest: true,
    programId: config.programId.toBase58(),
    targetAccountAbsent: true,
    artifactBytes: elf.length,
    artifactSha256: createHash("sha256").update(elf).digest("hex"),
    estimatedProgramDataRentLamports: programDataRent,
    estimatedTemporaryBufferRentLamports: bufferRent,
    estimatedProgramAccountRentLamports: programRent,
    estimatedFeePerTransactionLamports: feeLamports,
    estimatedPeakDeploymentLiquidityLamports: peakLamports,
    estimatedPeakDeploymentLiquiditySol: peakLamports / LAMPORTS_PER_SOL,
    explorerProgram: `https://explorer.solana.com/address/${config.programId.toBase58()}?cluster=devnet`,
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch(error => {
  // Avoid leaking a custom RPC URL, request payload, local path, or environment value.
  const message = error instanceof Error && /^Set the five|^Read-only preflight|^Expected Devnet|^Program or fee-payer|^Devnet requires|^Rent and fee|^Program artifact|^Devnet genesis|^Program ID already|^Devnet did not/.test(error.message)
    ? error.message
    : "Read-only Devnet preflight failed. Review local configuration and RPC reachability without printing credentials.";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
