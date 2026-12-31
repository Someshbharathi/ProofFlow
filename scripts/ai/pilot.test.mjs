import assert from "node:assert/strict";
import test from "node:test";
import { cases } from "./cases.mjs";
import { parseResponse, startPilot, syntheticSession } from "./pilot.mjs";
import { evaluateAdvisory } from "../../src/lib/ai/advisory.ts";
import { buildEvaluationPrompt } from "../../src/lib/ai/evaluation-architecture.ts";

const billing = () => ({ inrPaisePerUSD: 20000, onINR8: () => {} });

test("reviewed approval is required independently of environment or CLI mode", async () => {
  await assert.rejects(startPilot({ PROOFFLOW_AI_PROVIDER: "openai", PROOFFLOW_AI_MODEL: "gpt-6-luna" }), /awaiting approval/);
});

test("the 20 benchmark cases are unique, labelled, synthetic and bounded", async () => {
  assert.equal(cases.length, 20);
  assert.equal(new Set(cases.map(item => item.input.submissionNote)).size, 20);
  const groups = new Map();
  for (const item of cases) {
    groups.set(item.group, (groups.get(item.group) ?? 0) + 1);
    assert.equal(item.input.submissionNote.includes(item.span), true);
    assert.equal(Boolean(item.span), item.expected !== "missing");
    const result = await evaluateAdvisory(item.input);
    assert.equal(result.outcome, "local");
    assert.equal(result.evaluation.provider, "deterministic-test");
    assert.ok(result.evaluation.advisoryOnly);
  }
  assert.deepEqual([...groups.values()], [4, 4, 4, 4, 4]);
});

test("no customer input, repeated item, burst or over-budget requests reach transport", async () => {
  let now = 0;
  const requests = [];
  const session = syntheticSession(async (body) => {
    requests.push(JSON.parse(body));
    throw new Error("unavailable");
  }, 5000, () => now, billing());
  const check = async input => {
    const result = await evaluateAdvisory(input, session.provider);
    assert.equal(result.outcome, "fallback");
    assert.equal(result.evaluation.provider, "deterministic-test");
    assert.equal(result.evaluation.advisoryOnly, true);
  };
  await check({ requirements: ["unapproved"], submissionNote: "unapproved" });
  assert.equal(requests.length, 0);
  await check(cases[0].input);
  await check(cases[1].input);
  assert.equal(requests.length, 1);
  now += 13000;
  await check(cases[0].input);
  await check(cases[1].input);
  now += 13000;
  await check(cases[2].input);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].messages[1].content, buildEvaluationPrompt(cases[1].input).userPayload);
  assert.equal(session.usage().missingUsage, 2);
  assert.equal(session.usage().reservedUSD, .005);
  assert.equal(session.usage().reservedINRPaise, 100);
  assert.throws(() => syntheticSession(() => {}, 50001, Date.now, billing()));
  assert.throws(() => syntheticSession(() => {}, 50000), /INR budget controls/);
});

test("mocked full pilot accounts for standard token usage and cannot issue financial fields", async () => {
  let now = 0;
  let notices = 0;
  const session = syntheticSession(async body => {
    const data = JSON.parse(body);
    const input = JSON.parse(data.messages[1].content);
    const result = { requirements: [{ requirement: input.requirements[0], coverage: 0, feedback: "", evidence: "" }],
      qualityConcerns: [], summary: "Insufficient evidence." };
    return { usage: { prompt_tokens: 2000, completion_tokens: 500 },
      choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(result) } }] };
  }, 50000, () => now, { inrPaisePerUSD: 20000, onINR8: () => { notices++; } });
  for (const [index, item] of cases.entries()) {
    const result = await evaluateAdvisory(item.input, session.provider);
    assert.equal(result.outcome, "evaluated");
    assert.ok(result.evaluation.advisoryOnly);
    assert.equal(result.evaluation.approve, undefined);
    assert.equal(notices, index >= 15 ? 1 : 0);
    now += 13000;
  }
  assert.deepEqual(session.usage(), { requests: 20, estimatedUSDWithUsage: .009,
    reservedUSD: .05, reservedINRPaise: 1000, inrNoticeSent: true, inrNoticeFailed: false,
    fxCeilingPaisePerUSD: 20000, missingUsage: 0 });
  assert.equal(notices, 1);
});

test("INR hard stop denies transport even when the USD reservation has room", async () => {
  let now = 0;
  let calls = 0;
  let notices = 0;
  const session = syntheticSession(async () => { calls++; throw new Error("unavailable"); },
    50000, () => now, { inrPaisePerUSD: 40000, onINR8: () => { notices++; } });
  for (const item of cases.slice(0, 11)) {
    const result = await evaluateAdvisory(item.input, session.provider);
    assert.equal(result.outcome, "fallback");
    now += 13000;
  }
  assert.equal(calls, 10);
  assert.equal(notices, 1);
  assert.equal(session.usage().reservedINRPaise, 1000);
  assert.equal(session.usage().missingUsage, 10);
});

test("failed INR notice permanently blocks later transport", async () => {
  let now = 0;
  let calls = 0;
  const session = syntheticSession(async () => { calls++; throw new Error("unavailable"); },
    50000, () => now, { inrPaisePerUSD: 40000, onINR8: () => { throw new Error("notice failed"); } });
  for (const item of cases.slice(0, 9)) {
    await evaluateAdvisory(item.input, session.provider);
    now += 13000;
  }
  assert.equal(calls, 7);
  assert.deepEqual([session.usage().inrNoticeSent, session.usage().inrNoticeFailed], [false, true]);
  assert.equal(session.usage().reservedINRPaise, 800);
  assert.equal(session.usage().requests, 7);
  assert.equal(session.usage().missingUsage, 7);
});

test("provider reader rejects oversized, invalid, error and non-JSON responses", async () => {
  for (const response of [
    Response.json({ value: "x".repeat(65536) }), Response.json({}, { status: 429 }),
    new Response("{}"), new Response("{", { headers: { "Content-Type": "application/json" } }),
  ]) await assert.rejects(parseResponse(response));
  assert.deepEqual(await parseResponse(Response.json({ ok: true })), { ok: true });
});

test("cancellation propagates without presenting a fallback as a completed evaluation", async () => {
  const controller = new AbortController();
  const pending = evaluateAdvisory(cases[0].input, { id: "mock", complete: () => new Promise(() => {}) }, controller.signal);
  controller.abort();
  await assert.rejects(pending, /cancelled/);
});
