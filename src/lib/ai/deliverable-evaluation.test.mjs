import assert from "node:assert/strict";
import test from "node:test";
import { deterministicDeliverableEvaluator, extractEvaluationRequirements } from "./deliverable-evaluation.ts";

test("deterministic test provider returns structured advisory coverage", () => {
  const result = deterministicDeliverableEvaluator.evaluate({
    requirements: ["Provide responsive mobile layout", "Include keyboard accessible navigation"],
    submissionNote: "Implemented a responsive mobile layout. Navigation is keyboard accessible with visible focus states and screen reader labels.",
  });
  assert.equal(result.provider, "deterministic-test");
  assert.equal(result.advisoryOnly, true);
  assert.deepEqual(result.requirements.map((item) => item.status), ["covered", "covered"]);
  assert.deepEqual(result.missingRequirements, []);
});

test("missing requirements and quality concerns are reported without an approval decision", () => {
  const result = deterministicDeliverableEvaluator.evaluate({
    requirements: ["Provide responsive mobile layout", "Include keyboard accessible navigation"],
    submissionNote: "WIP: mobile work is not finished.",
  });
  assert.equal(result.requirements[0].status, "partial");
  assert.equal(result.requirements[1].status, "missing");
  assert.equal(result.missingRequirements.length, 2);
  assert.equal(result.qualityConcerns.length, 2);
  assert.equal("approved" in result, false);
  assert.equal("payment" in result, false);
});

test("requirement extraction is bounded and supports bullets and sentences", () => {
  assert.deepEqual(extractEvaluationRequirements("- Design the header.\n2. Add keyboard navigation!"), ["Design the header.", "Add keyboard navigation!"]);
  assert.equal(extractEvaluationRequirements(Array.from({ length: 30 }, (_, i) => `Requirement ${i + 1}.`).join("\n")).length, 16);
  assert.deepEqual(extractEvaluationRequirements("   "), []);
});
