# AI provider comparison and recommendation

Reviewed: 2026-12-16 (Asia/Kolkata)

## Decision status

This is a research snapshot, not approval to transmit project data or incur API charges. No provider key is configured, no vendor has received ProofFlow data, and no model quality or latency benchmark has been run. Prices and model availability change. Recheck the provider's official page before any launch.

## Candidate comparison

Prices are USD per million text tokens, standard paid rates, short input context where the provider distinguishes context lengths. Actual cost depends on prompts, reasoning tokens, retries and output size. No live benchmark was run for response latency or evaluation quality.

| Provider and candidate | Price and free tier | Structured output | Latency | Evaluation quality | Privacy and retention | Integration and demo fit |
| --- | --- | --- | --- | --- | --- | --- |
| OpenAI API, GPT-6 Luna | $0.10 input and $0.50 output. No free model rate tier is shown in model rate limits. | Structured Outputs supported on Responses and Chat Completions. | No latency SLO verified. Must benchmark end-to-end. | Not measured on ProofFlow milestones. Vendor positions Luna for focused, high-volume tasks. | API content is not used for model training by default, but abuse-monitoring logs may contain prompts and responses for up to 30 days. Zero Data Retention requires eligibility and approval. | Low-to-medium. Good first paid candidate because cost is low, schema-constrained output is supported, and the result contract fits text-only evaluation. Requires budget and data-handling approval. |
| Anthropic API, Claude Haiku 5.5 | $0.10 input and $0.50 output for prompts up to 100k tokens. A free inference tier is not listed in the model pricing table. | JSON structured outputs supported through `output_config.format` with a JSON Schema. | Vendor describes this as latency-sensitive, but no ProofFlow latency measurement exists. | Not measured on ProofFlow milestones. Must compare evidence grounding and false coverage against a curated rubric set. | Anthropic states retained API data is not used for model training without express permission, and prompts/outputs are not retained by default except for designated Covered Models that require 30-day retention. Confirm model eligibility and account terms at selection time. | Low-to-medium. Similar unit price to the OpenAI candidate and clear schema support. A viable second candidate for quality comparison. |
| Google Gemini Developer API, Gemini 4 Hydrogen | Free tier is offered for eligible models, with content used to improve products. Paid standard rates shown as $1.50 input and $7.50 output. | Gemini API supports JSON output against a supplied schema, with SDK validation support. | No ProofFlow latency benchmark exists. A broad model context does not predict request latency. | Not measured on ProofFlow milestones. Must compare against the same held-out evaluation set. | Free-tier content may be used to improve Google's products. The pricing page lists this as No on paid service for this model. Verify region, account tier and current terms. | Low-to-medium. Attractive for no-cost synthetic-only experiments, but do not use free-tier project data. Paid tier costs more than the other two current candidates. |

The comparison uses the [OpenAI pricing and model capability pages](https://developers.openai.com/api/docs/pricing), [OpenAI structured-output guide](https://developers.openai.com/api/docs/guides/structured-outputs), and [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data); [Anthropic model pricing](https://platform.claude.com/docs/en/about-claude/pricing), [structured-output guide](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) and [API data-retention policy](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention); and [Google Gemini Developer API pricing](https://aistudio.google.com/docs/pricing) and [structured-output guide](https://ai.google.dev/gemini-api/docs/structured-output).

## Recommendation

For a future opt-in pilot using synthetic or explicitly approved text, benchmark GPT-6 Luna and Claude Haiku 5.5 against the same held-out rubric examples. Start with GPT-6 Luna as the implementation candidate because its published standard cost is low and its API supports structured outputs. This is a candidate recommendation only. It does not establish that it is more accurate or faster for ProofFlow. Do not enable it until the supervisor approves provider, data fields, retention, region, notice, budget and rate limits.

Google Gemini is suitable for synthetic-only evaluation of model behavior. The free tier is not appropriate for private project content under the current posted product-improvement use. The paid tier may be reconsidered after a privacy and terms review.

Before selecting a provider, create a small reviewed evaluation set with rubric requirements, adversarial prompt-injection examples, unsupported claims, missing evidence and realistic submissions. Score coverage precision/recall, evidence exactness, unsupported feedback, refusal rate, response time p50/p95 and total cost. Keep human review as the decision owner.

## Provider-neutral implementation prepared locally

`src/lib/ai/evaluation-architecture.ts` defines bounded request validation, a provider interface, untrusted-data prompt construction, strict output/business-rule validation, exact-source evidence checks for requirement feedback, quality concerns and summary, an abortable timeout, safe provider errors, a process-local rate limiter, and a content-free history-store interface. Mocked tests exercise the provider contract, malformed outputs, injection text, timeout and rate limiting. No provider adapter is configured or called. The current authenticated route remains the clearly labelled deterministic local fallback and is disabled in production.

The rate limiter is process-local and suitable only for the current local-only endpoint. A production provider route would need a shared limiter, authenticated participant authorization, per-project consent, a configured budget ceiling and durable audit controls. Evaluation history should record minimal metadata only. Raw submissions, prompts, provider responses, file contents and private evidence are excluded from audit logs by default.
