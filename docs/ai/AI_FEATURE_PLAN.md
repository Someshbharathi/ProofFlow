# AI feature plan

Updated: 2026-12-14 (Asia/Kolkata)

## Current status

AI features are not implemented. Dashboard labels and sample values are illustrative. No model provider, API key, retrieval store, or production AI behavior has been verified.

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
