# AI feature plan

Updated: 2026-12-18 (Asia/Kolkata)

## Current status

The local checklist is deterministic. External AI is disabled. Dashboard labels and sample values are illustrative. No model provider, API key, retrieval store, or production AI behavior has been verified.

Phase 5 offline-only recheck: the preserved untracked `scripts/ai/review.mjs` checked all 20 synthetic cases and reported draft-label disagreements for IDs 2, 5 and 7. `npm.cmd run benchmark:ai` matched 17/20 draft labels, made zero external requests, and recorded zero API cost. These draft labels are not independently reviewed reference labels. Do not enable external AI until independent reviews and the private key are available; preserve the approved ₹10 cumulative cap, notify at ₹8, stop before ₹10, and do not configure automatic recharge or transmit private project data.

## Phase 3 operating boundary

The authenticated local project endpoint accepts only a submission UUID in a 1 KiB same-origin POST. It checks the loopback stack, participant identity and RLS before reading the note. It always uses the local checklist. Only the content-free writer receives service-role privileges. `evaluation_history` stores event, reviewer and submission IDs, provider, outcome, requirement count, covered count and timestamp. Reviewer-only RLS also requires current submission visibility. Five writes per reviewer per rolling minute are serialized in PostgreSQL, alongside the process throttle. History follows reviewer or submission deletion. There is no scheduled retention purge. Set retention before production. The last five checks are shown during review. Manual review remains available on failure.

The separate Node command `scripts/ai/benchmark.mjs` imports no project data. The only network path is gated by the null reviewed approval record in `scripts/ai/pilot.mjs`. Environment variables and CLI arguments alone cannot unlock it. No paid account or key is configured. After explicit approval and review of the frozen cases, scope an approval to one synthetic run, accepted privacy terms and $0.05. Inject `OPENAI_API_KEY`, `PROOFFLOW_AI_PROVIDER=openai` and `PROOFFLOW_AI_MODEL=gpt-6-luna` into that isolated process only. Never use a public prefix, the browser or a committed file.

A future approved `npm.cmd run benchmark:ai -- --pilot` first checks [account model access](https://developers.openai.com/api/reference/resources/models/methods/retrieve) with an eight-second timeout. It reserves a single exclusive run ticket before any completion. No ticket reset or rerun is authorized. Use one designated host and a dedicated project. The local ticket cannot enforce a global multi-host quota. Recheck list prices and project access before approval.

The [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) request uses a fixed HTTPS origin, no redirects, tools or retries, strict schema, `store: false`, at most 4 KiB of serialized input and 500 output tokens. It admits only the fixed synthetic prompts once each, at least 12.1 seconds apart. The application reserves $0.0025 before each attempt, even if it fails. The bounded reader caps JSON at 64 KiB. After 12 seconds, refusal, schema mismatch or ungrounded output, the advisory wrapper returns a labelled local fallback. Explicit cancellation stops the operation. An unavailable model case counts as a failure in metrics. Billing without reported usage is marked unknown. The cap is an application reservation using reviewed prices, not a billing guarantee.

### Reproduced offline benchmark

`npm.cmd run benchmark:ai` defaults to deterministic matching. On 2026-12-17 all 20 synthetic examples returned locally. Seventeen matched draft labels, macro F1 was 0.798, p50 was 0.016 ms and p95 was 0.19 ms for in-process scoring. Zero provider calls and $0 API cost. These microtimings exclude startup and network. Two humans still need to adjudicate coverage labels and evidence spans independently. Inspect all disagreements and unsupported claims. No external model quality, latency, reliability or cost was measured.

## Historical design and remaining product work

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

The original history interface described an early design. The current metadata table and access rules are documented above.

Automated mocked tests cover validation, injection-bearing text, output schema/business-rule checks, evidence grounding, provider timeout, safe provider failures, and request limits. They do not show that prompt injection can be eliminated or establish model quality. Security review and a curated human-reviewed benchmark remain necessary.

See `AI_PROVIDER_COMPARISON.md` for dated pricing and provider research. The first proposed experiment is the 20-case synthetic GPT-6 Luna benchmark. Defer any comparison with another paid provider. No external model call was made as part of this work.
