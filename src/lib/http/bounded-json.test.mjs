import assert from "node:assert/strict";
import test from "node:test";
import { readBoundedJson } from "./bounded-json.ts";

const request = (body, headers = {}) => new Request("https://example.test", {
  method: "POST",
  headers,
  body,
});

test("bounded JSON reads valid small requests", async () => {
  const result = await readBoundedJson(request('{"walletAddress":"abc"}'), 64);
  assert.deepEqual(result, { ok: true, body: { walletAddress: "abc" } });
});

test("bounded JSON rejects oversized declared bodies before reading", async () => {
  const result = await readBoundedJson(request("{}", { "content-length": "100" }), 10);
  assert.deepEqual(result, { ok: false, tooLarge: true });
});

test("bounded JSON rejects oversized streamed bodies without buffering them", async () => {
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("12345678901")); },
  });
  const result = await readBoundedJson(new Request("https://example.test", { method: "POST", body, duplex: "half" }), 10);
  assert.deepEqual(result, { ok: false, tooLarge: true });
});

test("bounded JSON rejects malformed JSON and invalid content length", async () => {
  assert.deepEqual(await readBoundedJson(request("{"), 10), { ok: false, tooLarge: false });
  assert.deepEqual(await readBoundedJson(request("{}", { "content-length": "NaN" }), 10), { ok: false, tooLarge: false });
});
