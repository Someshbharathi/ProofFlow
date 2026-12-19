import { strict as assert } from "node:assert";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Connection, PublicKey } = require("@solana/web3.js");
const UPGRADEABLE_LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

const endpoint = process.argv[2] ?? "http://127.0.0.1:8999";
const url = new URL(endpoint);
assert.equal(url.protocol, "http:", "only local HTTP RPC is allowed");
assert.ok(["127.0.0.1", "localhost", "::1"].includes(url.hostname), "RPC must be loopback");
assert.equal(url.username, "", "credentialed endpoints are not allowed");
assert.equal(url.password, "", "credentialed endpoints are not allowed");
assert.equal(url.search, "", "RPC query parameters are not allowed");

const connection = new Connection(url.toString(), "confirmed");
const rows = await connection.getProgramAccounts(UPGRADEABLE_LOADER, {
  commitment: "confirmed",
  encoding: "base64",
});

const accounts = rows.map(({ pubkey, account }) => {
  const raw = account.data;
  const data = Array.isArray(raw) && typeof raw[0] === "string"
    ? Buffer.from(raw[0], raw[1] ?? "base64")
    : Buffer.from(raw);
  const stateTag = data.length >= 4 ? data.readUInt32LE(0) : -1;
  let authority = null;
  if (stateTag === 1 && data.length >= 5) {
    if (data[4] === 1 && data.length >= 37) authority = new PublicKey(data.subarray(5, 37)).toBase58();
    return {
      address: pubkey.toBase58(),
      lamports: account.lamports,
      dataLength: data.length,
      authority,
    };
  }
  return null;
}).filter(Boolean);

console.log(JSON.stringify({ endpoint: `${url.protocol}//${url.host}`, activeBufferCount: accounts.length, activeBuffers: accounts }, null, 2));
