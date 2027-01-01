# Developer tooling

This file records verified ProofFlow developer-tool setup. The repository `AGENTS.md` remains the primary instruction file; third-party tools supplement its project, security, authorization, validation, and Git rules.

## Ponytail

- Installed version: 5.4.0.
- Location: `%USERPROFILE%\.codex\plugins\cache\ponytail\ponytail\5.4.0`.
- The official Codex marketplace install succeeded. SessionStart, UserPromptSubmit, and SubagentStart hooks passed standalone checks with disposable state.
- Activation in the current Codex session is not verified. This session did not receive Ponytail hook context, and the installed Codex executable cannot open its interactive `/hooks` view in this runtime. Trust the reviewed hooks in the normal Codex UI and start a new thread before treating Ponytail as active.
- Any Ponytail context is subordinate to the ProofFlow rules in `AGENTS.md`.

## Graphify

- Package: `graphifyy[sql]` 0.9.140.
- Python: 3.12.7.
- Isolated environment: `%LOCALAPPDATA%\ProofFlow\tools\graphify-0.9.140`.
- The official Graphify-Labs PyPI package and repository metadata were checked. The package defines CLI entry points and no install lifecycle script. The SQL extra installs the SQL grammar.
- `.graphifyignore` scopes the code graph to JavaScript, TypeScript, Rust/Anchor, and SQL, and explicitly excludes dependency/build folders, `.env` files, logs, and validator ledgers. `/graphify-out/` is ignored by Git.
- A nested disposable filter test confirmed `.ts`, `.rs`, and `.sql` were included while Python and Markdown were excluded. The initial root scan exposed a local validator-ledger path to Graphify's ignore predicate; the source was not read, and the ignore rules now prune validator and other local-only directories before traversal.
- ProofFlow graph generation passed: 153 code files, zero documents/papers/images, 1,144 nodes, 3,033 edges, and 21 SQL source paths. Graph source extensions are `.js`, `.mjs`, `.rs`, `.sql`, `.ts`, and `.tsx`.
- `graphify query 'escrow attestation verification' --budget 900` returned ProofFlow escrow Rust and TypeScript symbols. A second query returned migration/reconciliation context. A unique temporary TypeScript probe was added and removed using two `graphify update .` runs; Graphify added its two nodes and removed them again. No temporary source file remains.
- Use the local CLI with provider backends and query logging disabled:

  ```powershell
  $g = "$env:LOCALAPPDATA\ProofFlow\tools\graphify-0.9.140\Scripts\graphify.exe"
  $env:GRAPHIFY_BACKEND = 'none'
  $env:GRAPHIFY_QUERY_LOG_DISABLE = '1'
  & $g extract . --code-only
  & $g cluster-only . --no-label
  & $g query "authentication and escrow flow"
  ```

  Refresh the local graph with `& $g update .`. Do not use document/media extraction, hosted Graphify, MCP, or a model backend for ProofFlow.

## Addy Osmani Agent Skills

- Source: `https://github.com/addyosmani/agent-skills`, verified commit `abeb209c43eb9fff62ab078d48c16d8d11d6257c`.
- Installed project scope: `.agents/skills/`.
- Selected 11 skills: `planning-and-task-breakdown`, `api-and-interface-design`, `incremental-implementation`, `test-driven-development`, `debugging-and-error-recovery`, `performance-optimization`, `security-and-hardening`, `code-review-and-quality`, `git-workflow-and-versioning`, `shipping-and-launch`, and `source-driven-development`.
- Only Markdown skill and reference files were copied; no skill executable or dependency was installed. The pack's generic examples include subagent use, hard reset, push, and production deployment. `AGENTS.md` explicitly keeps those examples subordinate to ProofFlow's existing boundaries.
- Invoke only the skill that matches the task. Do not preload the `using-agent-skills` meta-skill.

## Privacy and status

Graphify code extraction is configured for local AST parsing with no model backend. No project source or documentation was intentionally transmitted to a third-party provider. OmniRoute remains uninstalled. No database, validator, production, or public-chain state was changed.

Graphify's local build, query, and add/remove incremental checks are verified. The selected skills use Codex's project skill layout, but automatic discovery needs a fresh Codex session. Ponytail activation also needs the normal VS Code Codex `/hooks` trust screen and a fresh thread. No plugin/model/service interaction was needed for the local graph. Record these activation limits in the handoff and do not describe Ponytail as active in this thread.
