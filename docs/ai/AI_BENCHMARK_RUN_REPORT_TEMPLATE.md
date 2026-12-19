# Synthetic AI benchmark review and run record

Use only for the frozen 20-case synthetic benchmark. Do not attach prompts, model output containing private information, project files, credentials, or participant data. Keep the external run disabled until all pre-run gates below are signed off.

## Pre-run gates

| Gate | Evidence | Reviewer/date |
| --- | --- | --- |
| Dataset version and SHA-256 frozen |  |  |
| Reviewer A independently labeled all 20 coverage classes and evidence spans | Private review record reference |  |
| Reviewer B independently labeled all 20 coverage classes and evidence spans | Private review record reference |  |
| All differences adjudicated; final reference labels frozen |  |  |
| Provider/data handling and private key custody approved | Do not record key or account secret |  |
| Exact model ID, endpoint, token caps and current price tier verified |  |  |
| One-time run authorization and no-retry guard confirmed |  |  |
| Hard USD cap mapped to INR using approved billing conversion |  |  |
| Deterministic fallback and human-only financial authority verified |  |  |

Any incomplete row means no provider request. Keep `scripts/ai/pilot.mjs` locked until gates are complete.

## Per-run record

| Field | Value |
| --- | --- |
| Run ID / UTC start and end |  |
| Benchmark commit and dataset hash |  |
| Provider / model / API endpoint |  |
| Price tier and current rates |  |
| Number of cases / attempts / failures |  |
| Input tokens / output tokens |  |
| Provider-reported cost (USD) |  |
| Application-reserved cost (USD) |  |
| Posted billing cost (INR) / conversion source and date |  |
| Previous cumulative spend (INR) |  |
| This run cumulative spend (INR) |  |
| Remaining authorization before ₹10 cap (INR) |  |
| Offline baseline and model macro-F1 |  |
| Refusals / incomplete outputs / invalid schema / ungrounded claims |  |
| Human reviewer decision and disagreements |  |

## Spend stops

- At cumulative **₹8**, notify the supervisor and do not start another run until the remaining budget is reviewed.
- Stop all requests before projected or actual cumulative charges reach **₹10**. Reserve unknown or pending charges at the maximum request reservation.
- If token usage, conversion, billing, or provider charge is missing or uncertain, treat the maximum reserved amount as spent and block additional requests.
- No automatic retries, recharges, reruns, model checks, or key validation requests. Preserve a zero-external-request offline path.

Store only aggregate counts, synthetic case IDs, version/hash, token totals, costs, outcome metrics and sanitized errors. Never store the private API key or full private project data in this report.
