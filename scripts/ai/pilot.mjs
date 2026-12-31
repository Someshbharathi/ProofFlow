import { open } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { readBoundedJson } from "../../src/lib/http/bounded-json.ts";
import { createPilotProvider } from "../../src/lib/ai/openai-pilot.ts";
import { buildEvaluationPrompt } from "../../src/lib/ai/evaluation-architecture.ts";
import { cases } from "./cases.mjs";

const model = "gpt-6-luna";
const origin = "https://api.openai.com/v1";
// A reviewed code change is required after provider, privacy and budget approval.
// No environment variable or CLI flag can grant approval.
const approvedPilot = null;
const allowedPayloads = new Set(cases.map(c => buildEvaluationPrompt(c.input).userPayload));

export async function parseResponse(response) {
  if (response.status !== 200 || !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
    throw new Error("Provider did not return JSON.");
  }
  const result = await readBoundedJson(response, 65536);
  if (!result.ok) throw new Error("Invalid or oversized provider response.");
  return result.body;
}

// One session per approved benchmark. The per-run reservation is consumed even on failure.
export function syntheticSession(send, ceilingMicros, now = Date.now, billing) {
  if (!Number.isSafeInteger(ceilingMicros) || ceilingMicros < 2500 || ceilingMicros > 50000) {
    throw new Error("Invalid spending ceiling.");
  }
  const fxCeiling = billing?.inrPaisePerUSD;
  if (!Number.isSafeInteger(fxCeiling) || fxCeiling < 1 ||
      !Number.isSafeInteger(ceilingMicros * fxCeiling) ||
      typeof billing.onINR8 !== "function") throw new Error("INR budget controls are unavailable.");
  let reserved = 0;
  let measured = 0;
  let unknown = 0;
  let availableAt = 0;
  let notifiedINR8 = false;
  let noticeFailed = false;
  const sent = new Set();
  const reservedINRPaise = micros => Math.ceil(micros * fxCeiling / 1e6);
  const provider = createPilotProvider(async (body, signal) => {
    const payload = body.messages[1].content;
    const serialized = JSON.stringify(body);
    if (signal.aborted || noticeFailed || !allowedPayloads.has(payload) || sent.has(payload) ||
        body.messages[0].content !== buildEvaluationPrompt(cases[0].input).systemPrompt ||
        Buffer.byteLength(serialized) > 4096 || body.model !== model || body.store !== false ||
        body.max_completion_tokens !== 500 || now() < availableAt || reserved + 2500 > ceilingMicros ||
        reservedINRPaise(reserved + 2500) > 1000) {
      throw new Error("Pilot request denied.");
    }
    reserved += 2500;
    availableAt = now() + 12100;
    if (!notifiedINR8 && reservedINRPaise(reserved) >= 800) {
      try {
        billing.onINR8();
        notifiedINR8 = true;
      } catch {
        noticeFailed = true;
        throw new Error("Budget notice unavailable.");
      }
    }
    sent.add(payload);
    unknown++;
    const response = await send(serialized, signal);
    const { prompt_tokens: input, completion_tokens: output } = response?.usage ?? {};
    if (!Number.isSafeInteger(input) || input < 1 || input > 20000 ||
        !Number.isSafeInteger(output) || output < 0 || output > 500) {
      throw new Error("Missing or invalid usage.");
    }
    measured += input + 5 * output; // tenths of a micro-dollar, standard uncached rates
    unknown--;
    return response;
  });
  return {
    provider,
    wait: () => delay(Math.max(0, availableAt - now())),
    usage: () => ({ requests: sent.size, reservedUSD: reserved / 1e6,
      reservedINRPaise: reservedINRPaise(reserved), inrNoticeSent: notifiedINR8,
      inrNoticeFailed: noticeFailed,
      fxCeilingPaisePerUSD: fxCeiling, estimatedUSDWithUsage: measured / 1e7, missingUsage: unknown }),
  };
}

export async function startPilot(env = process.env) {
  if (!approvedPilot || approvedPilot.model !== model || approvedPilot.scope !== "synthetic-v1" ||
      approvedPilot.privacyAccepted !== true || approvedPilot.maxMicros !== 50000 ||
      !Number.isSafeInteger(approvedPilot.inrPaisePerUSD) || approvedPilot.inrPaisePerUSD < 1) {
    throw new Error("Synthetic pilot is awaiting approval.");
  }
  const key = env.OPENAI_API_KEY;
  if (env.PROOFFLOW_AI_PROVIDER !== "openai" || env.PROOFFLOW_AI_MODEL !== model ||
      !key || !/^[\x21-\x7e]{20,512}$/.test(key) || env.NEXT_PUBLIC_OPENAI_API_KEY ||
      env.NODE_ENV === "production") throw new Error("Pilot settings rejected.");

  const request = async (path, signal, body) => {
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET", redirect: "error", cache: "no-store", credentials: "omit",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body, signal,
    });
    return parseResponse(response);
  };
  const account = await request("/models/" + model, AbortSignal.timeout(8000));
  if (account?.id !== model || account.object !== "model") throw new Error("Model unavailable.");
  // Exclusive, persistent ticket across process restarts. No participant data or key on disk.
  const ticket = await open(new URL("./.synthetic-v1.reserved", import.meta.url), "wx", 0o600);
  await ticket.close();
  return syntheticSession((body, signal) => request("/chat/completions", signal, body),
    approvedPilot.maxMicros, Date.now, { inrPaisePerUSD: approvedPilot.inrPaisePerUSD,
      onINR8: () => console.warn("Synthetic AI pilot reserved spend reached INR 8; the INR 10 hard stop remains active.") });
}
