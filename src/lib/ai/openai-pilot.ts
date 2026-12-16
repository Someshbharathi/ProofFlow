import type { EvaluationProvider, ProviderRequest } from "./evaluation-architecture.ts";

// Offline contract for the synthetic pilot. No credentials, network transport or route.
const model = "gpt-6-luna";
const text = { type: "string" };
const objects = (properties: Record<string, unknown>) => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});
const schema = objects({
  requirements: {
    type: "array",
    items: objects({ requirement: text, coverage: { type: "number" }, evidence: text, feedback: text }),
  },
  qualityConcerns: { type: "array", items: objects({ concern: text, evidence: text }) },
  summary: text,
});

function buildRequest({ systemPrompt, userPayload }: ProviderRequest) {
  return {
    model,
    store: false,
    max_completion_tokens: 500,
    messages: [
      { role: "developer", content: systemPrompt },
      { role: "user", content: userPayload },
    ],
    response_format: { type: "json_schema", json_schema: { name: "milestone_review", strict: true, schema } },
  } as const;
}

type Transport = (body: ReturnType<typeof buildRequest>, signal: AbortSignal) => Promise<unknown>;

/** Pass through evaluateWithProvider for cancellation, limits and evidence checks. */
export function createPilotProvider(completeChat: Transport): EvaluationProvider {
  return {
    id: model,
    async complete(request) {
      const result = await completeChat(buildRequest(request), request.signal);
      const choices = (result as { choices?: unknown } | null)?.choices;
      if (!Array.isArray(choices) || choices.length !== 1 || choices[0]?.finish_reason !== "stop") {
        throw new Error("Incomplete evaluation.");
      }
      const message = choices[0].message;
      if (message?.role !== "assistant" || message.refusal != null || message.tool_calls != null ||
          typeof message.content !== "string" || message.content.length > 32_000) {
        throw new Error("Invalid evaluation.");
      }
      return JSON.parse(message.content) as unknown;
    },
  };
}
