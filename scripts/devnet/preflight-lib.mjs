import { resolve } from "node:path";
import { PublicKey } from "@solana/web3.js";

export const LOCAL_PROGRAM_ID = "9g9oKTmG9QdeEPgmHGKkjm6RW1vt5Bc1uvAzqDH79suE";

export function parseDevnetPreflightConfig(env) {
  const rpcValue = env.PROOFFLOW_DEVNET_RPC_URL;
  const genesis = env.PROOFFLOW_DEVNET_GENESIS_HASH;
  const programValue = env.PROOFFLOW_DEVNET_PROGRAM_ID;
  const feePayerValue = env.PROOFFLOW_DEVNET_FEE_PAYER_PUBLIC_KEY;
  const artifactValue = env.PROOFFLOW_DEVNET_ELF_PATH;
  if (![rpcValue, genesis, programValue, feePayerValue, artifactValue].every(value => typeof value === "string" && value.trim())) {
    throw new Error("Set the five documented Devnet preflight values in the process environment.");
  }
  const rpc = new URL(rpcValue);
  if (rpc.protocol !== "https:" || rpc.hostname !== "api.devnet.solana.com" || rpc.username || rpc.password || rpc.search || rpc.hash) {
    throw new Error("Read-only preflight accepts only the official HTTPS Solana Devnet RPC without embedded credentials.");
  }
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(genesis)) throw new Error("Expected Devnet genesis hash is malformed.");
  let programId, feePayer;
  try {
    programId = new PublicKey(programValue);
    feePayer = new PublicKey(feePayerValue);
  } catch {
    throw new Error("Program or fee-payer public key is malformed.");
  }
  if (programId.toBase58() === LOCAL_PROGRAM_ID) throw new Error("Devnet requires a separate program identity from localnet.");
  return { rpc: rpc.href, genesis, programId, feePayer, artifactPath: resolve(artifactValue) };
}

export function estimatePeakLamports({ bufferRent, programDataRent, programRent, feeLamports, feeCount = 10 }) {
  const values = [bufferRent, programDataRent, programRent, feeLamports, feeCount];
  if (values.some(value => !Number.isSafeInteger(value) || value < 0) || feeCount < 1 || feeCount > 100) {
    throw new Error("Rent and fee estimates must be bounded nonnegative safe integers.");
  }
  const total = BigInt(bufferRent) + BigInt(programDataRent) + BigInt(programRent) + BigInt(feeLamports) * BigInt(feeCount);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Combined deployment estimate exceeds the safe integer bound.");
  return Number(total);
}
