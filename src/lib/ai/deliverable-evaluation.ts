export type DeliverableEvaluationInput = {
  requirements: string[];
  submissionNote: string;
};

export type RequirementResult = {
  requirement: string;
  coverage: number;
  status: "covered" | "partial" | "missing";
};

export type DeliverableEvaluation = {
  provider: "deterministic-test";
  advisoryOnly: true;
  requirements: RequirementResult[];
  missingRequirements: string[];
  qualityConcerns: string[];
  summary: string;
};

export interface DeliverableEvaluator {
  readonly provider: string;
  evaluate(input: DeliverableEvaluationInput): DeliverableEvaluation;
}

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into", "is", "it", "of", "on", "or", "the", "to", "with",
]);

function meaningfulTerms(value: string): Set<string> {
  return new Set((value.toLocaleLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((word) => !STOP_WORDS.has(word)));
}

/**
 * A deterministic local test adapter. It performs token overlap only; it is not
 * an AI model and cannot approve work or authorize financial actions.
 */
export const deterministicDeliverableEvaluator: DeliverableEvaluator = {
  provider: "deterministic-test",
  evaluate(input) {
    const note = typeof input.submissionNote === "string" ? input.submissionNote.trim().slice(0, 5000) : "";
    const noteTerms = meaningfulTerms(note);
    const requirements = input.requirements.slice(0, 16).map((raw) => raw.trim().slice(0, 400)).filter(Boolean);
    const results = requirements.map((requirement): RequirementResult => {
      const terms = meaningfulTerms(requirement);
      const overlap = [...terms].filter((term) => noteTerms.has(term)).length;
      const coverage = terms.size === 0 ? 0 : Math.round((overlap / terms.size) * 100) / 100;
      return { requirement, coverage, status: coverage >= 0.65 ? "covered" : coverage >= 0.25 ? "partial" : "missing" };
    });
    const missingRequirements = results.filter((item) => item.status !== "covered").map((item) => item.requirement);
    const qualityConcerns: string[] = [];
    if (note.length < 80) qualityConcerns.push("The submission note is brief; a human reviewer may need more context.");
    if (/\b(todo|tbd|wip|incomplete|not done|not finished|blocked)\b/i.test(note)) {
      qualityConcerns.push("The submission note contains a term that may indicate unfinished work.");
    }
    const coveredCount = results.filter((item) => item.status === "covered").length;
    const summary = results.length === 0
      ? "No written requirements were available for comparison."
      : `${coveredCount} of ${results.length} written requirement${results.length === 1 ? " was" : "s were"} matched by this local text heuristic.`;
    return { provider: "deterministic-test", advisoryOnly: true, requirements: results, missingRequirements, qualityConcerns, summary };
  },
};

/** Convert authored requirement text into bounded, reviewable items for the test adapter. */
export function extractEvaluationRequirements(description: string): string[] {
  if (typeof description !== "string") return [];
  return description
    .split(/\r?\n|(?<=[.!?])\s+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 16)
    .map((line) => line.slice(0, 400));
}
