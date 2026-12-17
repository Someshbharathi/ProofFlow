import { deterministicDeliverableEvaluator } from "./deliverable-evaluation.ts";
import {
  evaluateWithProvider, EvaluationProviderError, validateEvaluationRequest,
  type EvaluationProvider,
} from "./evaluation-architecture.ts";

// The caller owns consent and eligibility. No implicit environment-based dispatch.
export async function evaluateAdvisory(raw: unknown, provider?: EvaluationProvider, signal?: AbortSignal) {
  const input = validateEvaluationRequest(raw);
  if (signal?.aborted) throw new EvaluationProviderError("Evaluation was cancelled.");
  if (provider) {
    try {
      const evaluation = await evaluateWithProvider(provider, input, { signal, timeoutMs: 12_000 });
      return { outcome: "evaluated" as const, evaluation };
    } catch (error) {
      if (signal?.aborted || !(error instanceof EvaluationProviderError)) throw error;
    }
  }
  return {
    outcome: provider ? "fallback" as const : "local" as const,
    evaluation: deterministicDeliverableEvaluator.evaluate(input),
  };
}
