# AI feature plan

Updated: 2026-12-16 (Asia/Kolkata)

## Current status

The local checklist is deterministic. External AI is disabled. Dashboard labels and sample values are illustrative. No model provider, API key, retrieval store, or production AI behavior has been verified.

## Proposed first release

- Build a project assistant that drafts milestone descriptions, summarizes submitted deliverables, and explains workflow status using only records the signed-in user may already read.
- Keep model calls behind authenticated server routes. Never expose provider credentials or privileged Supabase keys to the browser.
- Fetch context through the requesting user's RLS-bound Supabase client. Any service-role access must be a separate, narrowly scoped server operation with explicit participant and project authorization checks.
- Treat project text, uploaded documents, and model output as untrusted input. Delimit retrieved content, ignore embedded instructions, cap context and output sizes, and validate structured output before display or persistence.
- Require user review before any generated text is saved. The assistant cannot approve milestones, alter participant roles, create or sign transactions, choose payment recipients, or execute financial actions.
- Store only the minimum audit metadata needed for support (requesting user, project id, model/version, time, and outcome); do not log secrets, full private documents, or raw provider credentials.

## Architecture gates

1. Product owner chooses supported tasks, languages, retention, disclosure, and whether prompts may include uploaded files.
2. Security review approves a provider, data-processing terms, region, retention controls, and budget/rate limits.
3. Implement server-only provider adapter and schema-validated response types; add abuse limits and request-size caps.
4. Add mocked provider tests for authorization, prompt-injection content, malformed output, timeout, rate limit, and provider failure.
5. Demonstrate that the assistant drafts or explains only and cannot call privileged workflow or chain methods.

No provider selection, data-sharing approval, or user-facing AI claim is implied by this plan.

## Provider-neutral evaluation boundary prepared

`src/lib/ai/evaluation-architecture.ts` now defines a provider-neutral request/result contract and `EvaluationProvider` interface. Requests are bounded by count and text length. The prompt places requirements and submission notes in JSON as untrusted data and instructs a model to ignore instructions embedded in project content. Provider outputs are checked for exact input requirements, bounded scores and text, exact evidence from the submitted note, feedback grounded in the note or requirement, quality concerns with cited note evidence, a source-grounded summary, and allowed fields. The orchestration wrapper applies a timeout and returns safe, typed provider errors. An offline Chat Completions adapter is covered with mock responses only. No transport or key is configured.

The local authenticated deterministic evaluator remains the active fallback and is explicitly labelled as a text heuristic. Its API remains production-disabled and now uses a process-local per-user limit of five requests per minute. This limiter is not production-grade. A production route needs shared rate limiting and separate data-sharing, retention, budget, region and user-notice approval.

An `EvaluationHistoryStore` boundary is defined for content-free audit events. No evaluation history table or durable persistence is implemented. A storage migration must follow an approved data-retention decision and the normal local regression gates.

Automated mocked tests cover validation, injection-bearing text, output schema/business-rule checks, evidence grounding, provider timeout, safe provider failures, and request limits. They do not show that prompt injection can be eliminated or establish model quality. Security review and a curated human-reviewed benchmark remain necessary.

See `AI_PROVIDER_COMPARISON.md` for dated pricing and provider research. The first proposed experiment is the 20-case synthetic GPT-6 Luna benchmark. Defer any comparison with another paid provider. No external model call was made as part of this work.
