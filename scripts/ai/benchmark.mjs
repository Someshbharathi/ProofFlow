import { cases } from "./cases.mjs";
import { startPilot } from "./pilot.mjs";
import { evaluateAdvisory } from "../../src/lib/ai/advisory.ts";

const classes = ["covered", "partial", "missing"];
const ratio = (a, b) => b ? Number((a / b).toFixed(4)) : 0;

async function benchmark(pilot) {
  const rows = [];
  for (const item of cases) {
    if (pilot) await pilot.wait();
    const start = performance.now();
    const { evaluation, outcome } = await evaluateAdvisory(item.input, pilot?.provider);
    const elapsed = performance.now() - start;
    // A successful local fallback is still a failed model case.
    const result = evaluation.requirements[0];
    rows.push({
      id: item.id, group: item.group, expected: item.expected,
      predicted: outcome === "fallback" ? "unavailable" : result.status,
      spanMatch: item.span && outcome === "evaluated" ? result.evidence.includes(item.span) : null,
      ms: Math.round(elapsed * 1000) / 1000,
    });
  }
  const perClass = {};
  for (const label of classes) {
    const correct = rows.filter(row => row.expected === label && row.predicted === label).length;
    const predicted = rows.filter(row => row.predicted === label).length;
    const actual = rows.filter(row => row.expected === label).length;
    perClass[label] = { precision: ratio(correct, predicted), recall: ratio(correct, actual),
      f1: ratio(2 * correct, predicted + actual) };
  }
  const times = rows.map(row => row.ms).sort((a,b) => a - b);
  const percentile = p => times[Math.ceil(times.length * p) - 1];
  const available = rows.filter(row => row.predicted !== "unavailable").length;
  const spans = rows.filter(row => row.spanMatch !== null);
  console.log(JSON.stringify({
    provider: pilot ? "gpt-6-luna" : "local deterministic baseline",
    draftLabels: true, cases: rows.length, available, reliability: ratio(available, rows.length),
    correct: rows.filter(row => row.expected === row.predicted).length, perClass,
    macroF1: ratio(Object.values(perClass).reduce((sum, c) => sum + c.f1, 0), 3),
    referenceSpanMatch: spans.length ? ratio(spans.filter(row => row.spanMatch).length, spans.length) : null,
    p50Ms: percentile(.5), p95Ms: percentile(.95),
    usage: pilot?.usage() ?? { requests: 0, estimatedUSDWithUsage: 0 }, rows,
  }, null, 2));
}

try {
  const mode = process.argv[2] ?? "--baseline";
  if (!["--baseline", "--pilot"].includes(mode) || process.argv.length > 3) throw new Error();
  await benchmark(mode === "--pilot" ? await startPilot() : undefined);
} catch {
  console.error("Benchmark unavailable. Check approval, local configuration and pilot limits.");
  process.exitCode = 1;
}
