import test from "node:test";
import assert from "node:assert/strict";
import { isLoopbackHttpEndpoint } from "./local-network.ts";

test("local escrow accepts loopback HTTP endpoints on any available port", () => {
  for (const endpoint of ["http://127.0.0.1:8996", "http://localhost:56421/", "http://[::1]:8997"]) {
    assert.equal(isLoopbackHttpEndpoint(endpoint), true, endpoint);
  }
});

test("local escrow rejects remote, credential-bearing, and non-root endpoints", () => {
  for (const endpoint of [
    undefined,
    "https://127.0.0.1:8996",
    "http://10.0.0.4:8996",
    "http://127.0.0.1.evil.invalid:8996",
    "http://user:password@127.0.0.1:8996",
    "http://127.0.0.1:8996/rpc",
    "http://127.0.0.1:8996/?key=value",
    "http://127.0.0.1:8996/#fragment",
    "ftp://127.0.0.1:8996/",
  ]) assert.equal(isLoopbackHttpEndpoint(endpoint), false, String(endpoint));
});
