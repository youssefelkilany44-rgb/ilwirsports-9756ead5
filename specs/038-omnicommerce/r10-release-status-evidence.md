# R10 Domain20 executing release status

## Scope and authority

Requirement: D20-store_get_release_status; Spec038 FR-04/FR-05 and SC-03. This is an implementation package, not completion of the wider operational domain or a production release.

Owner: Agent05/d20_release_status. Isolated worktree D:/app/ilwir-omni-agent05-r10-ops, branch fix/omnicommerce-r10-release-status, base 9965f0e4a2fe27c718c8dab5da4a0ec682adb28c. Exact ownership is recorded in R10-D20-OWNERSHIP.json in the existing shared bus. Root approved the additive canonical generator/test scope. No shared requirements, tasks, STATE, HANDOFF, central registry, applied SQL or production settings were edited.

Existing equivalents were inspected: get_api_version reports contract and documentation versions, get_mcp_health proves the current authenticated invocation, and store_remote_health reports role-visible capability candidates. None supplies the executing build's source identity. The canonical version emitter and ilwir-runtime-source-v1 digest already exist and are reused.

## Implementation decision

The existing scripts/bump-version.mjs now emits BUILD_SOURCE_INTEGRITY in the existing ignored src/generated/repo-info.ts, using the same object already emitted into public/version.json. The digest algorithm, inputs and exclusions are unchanged. The timestamp/branch fallbacks are deliberately not treated as freshness evidence.

The server reader uses a Vite eager glob for the single literal /src/generated/repo-info.ts path. The production Vite configuration already invokes the emitter before building, including direct Vite invocations. There is no HTTP fetch of a cached version file, runtime filesystem scan, runtime environment dump or new dependency. A fresh checkout without the ignored module remains type-resolvable and returns unavailable metadata. Plain Node source-only manifest extraction does not execute the reader's Vite macro.

The shared projection validates only allow-listed fields. A Git SHA requires exactly40 hex characters and a git/env origin. A source snapshot requires the known scheme, SHA256, a complete status, a64-hex digest and a positive bounded input count. Invalid, missing, foreign-scheme or partial snapshots do not become identity evidence. Inputs may carry exact expected_commit_sha and expected_source_digest pins; comparisons distinguish not_requested, match, mismatch and unavailable. A match is only a comparison of caller-supplied pins with reported metadata.

The output explicitly leaves metadata freshness, built assets, remote main, Lovable import, completed deployment, database migrations, backup/recovery and browser acceptance unverified. It exposes no principal ID, token, arbitrary module exports, branch names, filesystem paths or credential values. The MCP handler uses the existing store staff guard and fixed errors, then invokes this same shared server reader. There are no production writes or provider actions.

## Registration handoff to Agent01

Canonical name: store_get_release_status.
Tool: src/lib/mcp/tools/store-get-release-status.ts.
Module: agent5OperationsModule from src/lib/mcp/domains/agent5-operations.ts.
At the canonical src/lib/mcp/index.ts composition, import and include agent5OperationsModule exactly once in composeOmniDomainModules to register its policy metadata. That call currently discards the composed tool array; it does not add runtime tools. Import storeGetReleaseStatusTool from ./tools/store-get-release-status and include it exactly once in the separate tools: wrapTools([...]) array supplied to defineMcp. Prove one runtime registration and one policy entry with generated SDK manifest and signed discovery/schema parity. Do not claim reachability from module composition alone.
Audience: store_manager, admin, super_admin. Domain merchant, ownerLane agent5, risk read, confirmation none, idempotency read_only, version1.0.0, workflow operations.release-status.
Inputs: optional exact40-hex expected_commit_sha, optional exact64-hex expected_source_digest.
Output: result, strictly validated by releaseStatusSchema.

Agent01/root must regenerate the actual combined SDK manifest, D9/inventory/policy evidence and validate signed runtime/schema/name parity after registration. This package deliberately does not claim reachability before that step. Current deployment metadata cannot prove another connector has refreshed its cached tool list.

## Validation receipts

- Canonical emitter negative control: new fingerprint-export assertion failed before the one-line generator change,1failed/7skipped, exit1. Log R10-D20-emitter-red.log.
- Initial shared projection/MCP suites:34/34, exit0. Added runtime binding coverage and finalized exact-length input constraints afterward.
- Final four-suite run:49/49, exit0,11.18s, existing happy-dom and --project unit --maxWorkers1 --minWorkers1. Suites:038-r10-release-status.test.ts (26),038-r10-release-status-mcp.test.ts (9),build-version-emitter.test.ts (8),036-r207-build-integrity.test.ts (6). Log R10-D20-focused-final.log.
- Actual generated-module presence check: canonical emitter ran to isolated bus output, its exact generated module copied into this worktree's ignored generated path, then the real server reader matched the embedded fingerprint and made no HTTP call.2/2 targeted tests passed,24skipped, exit0. Log R10-D20-emitted-binding.log. The preceding49-test run exercised the absent-module path. The tracked public/version.json was not modified.
- Existing emitter backslash fixture was corrected to contain real backslashes; previously JavaScript discarded its unnecessary escapes. Eight emitter tests passed with the intended fixture.
- Scoped ESLint on the seven changed/new TypeScript files:exit0. Log R10-D20-lint-final.log. git diff --check clean.
- No full TypeScript, production build or heavy guard was run by this worker. Root owns the exclusive gate and combined source.

## Recovery and remaining acceptance

No migration is required. No rows, money, scheduled jobs, flags or deployments were changed. Revert this scoped source package through the protected normal release path if needed; no database compensation is required.

Before release: independent exact-commit review; Agent01 registration and generated-artifact parity; protected combined TypeScript/guard and normal promotion; exact Lovable import/build/deployment proof. After release: authenticated authorized-store role call, unauthorized denial and real tool discovery, then compare reported runtime metadata with the reviewed archive under the same source digest scheme. Separately verify both domains, provider deployment receipt, assets and source-dependent behavior. An unknown Lovable Git SHA remains unknown even when the source digest matches.

Remaining convergence tasks for the coordinator to append without rewriting existing tasks:
1. Register/review/deploy this D20 diagnostic and prove real signed role-scoped calls with exact runtime pins.
2. Complete the distinct D20 backup/recovery, operational readiness, global audit and configuration snapshot/compare/restore requirements against real authorities; this reader does not implement them.
3. Keep original778 obligations and existing sports/app acceptance separate. No ledger status was upgraded by this worker.

## Skills and primary references

| Skill | Invoked how | Effect |
|---|---|---|
| WorkBuddy hub | Read installed SKILL.md and relevant catalog entries | Located actual architecture and DevOps experts. |
| WorkBuddy Software Architect | Read SKILL.md and complete persona | Reused one version authority and separated evidence boundaries. |
| WorkBuddy DevOps Automation Engineer | Read SKILL.md and complete persona | Preserved source/import/deployment/recovery distinctions and protected release path. |
| spec-implement | Read complete skill; prerequisite command with SPECIFY_FEATURE_DIRECTORY=specs/038-omnicommerce and SPECIFY_FEATURE_NO_PERSIST=1 | Confirmed correct Spec038 artifacts; no extension hook or checklist directory exists. |
| spec-converge | Read complete skill and assessed scoped gaps | Handed append-only remaining tasks to root, the sole tasks writer; no phase completion claim. |

Official reference inspected: https://modelcontextprotocol.io/specification/2025-11-25/server/tools (typed input/output and annotation limits), https://vite.dev/guide/features#glob-import (literal glob and eager imports), https://vite.dev/guide/env-and-mode (build-time constants and exposure boundaries). Repository source, not changing upstream package assumptions, controls implementation.

DID: Implemented truthful runtime metadata comparison and authenticated typed MCP adapter.
EVIDENCE: The exact local tests, emitter negative control, generated binding and scoped lint above.
FAILED: Initial fingerprint-export test before repair; original emitter fixture lint before correction.
BLOCKED: No current implementation blocker for this package. Central registration and release gates remain coordinator-owned dependencies.
NOT DONE: Independent review, combined full TypeScript/guard, canonical registration, push, deployment, browser/OAuth live acceptance and other D20 capabilities.
NEXT: Coordinator review/register/integrate this exact candidate, then continue the next bounded operational task.
Self-score:8/10 for source-only scope; external and integrated evidence remain open.
