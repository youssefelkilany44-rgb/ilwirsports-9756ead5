# R10 Article Brain compiler boundary correction

## Scope and authority

This isolated Agent04 package starts at `7e10bc22b66471c138c3aea22f7c970d2f52b18d` on `feat/omnicommerce-04-article-types-r10`. It corrects the article diagnostics recorded by the parent's failed combined compiler run. It supports Domain 16 and `R10-ARTICLE10` / T041; it does not close their integration, migration, publication or full observed MYT-day acceptance requirements.

The authoritative current requirements were read from Agent05's `specs/038-omnicommerce/{master-specification.md,requirements.json,tasks.md}`. `R10-ARTICLE10` supersedes the older five-per-UTC-day policy with at least ten distinct quality first publications and successful public receipts per complete Asia/Kuala_Lumpur day. This correction preserves the existing policy and all quality, source, manual-content, budget and public-evidence authorities. Agent05 alone coordinates schedule activation and production release.

## Reproduced failure

The parent's exact full compiler diagnostics at the base are preserved in shared bus `R10-AGENT04-7e10bc22b664-run01-tsc-full.log`, SHA256 `4eed1d42f9bce138a46ba497b7accfe064965b015c71419e98d510fa2852daf3`. The article subset reports unreachable `data` on ungenerated RPC results, nullable article revisions after object replacement, readonly editorial arrays not assignable to database JSON, an inferred recursive public-verifier return, and an optional child passed to the email Preview component. This package does not claim a successful full compiler run; the parent owns that combined gate.

## Implemented behavior

- `article-rpc-result.ts` defines a type-only response boundary with `data: unknown`. Existing caller validation still decides whether a payload is usable; no generated database types, RPC parameters, runtime casts or SQL authorities are weakened.
- Article budget, pipeline, editorial review, skills, public verification, runtime and shortfall callers explicitly use that boundary before inspecting the returned data or errors.
- Product autopilot captures a valid revision after any metadata repair, uses that same revision for the readiness/review/publication sequence, and refuses a missing returned revision before review or publication. Earlier metadata compare-and-swap filters remain intact.
- Editorial metadata copies readonly topic links into its JSON brief and checks the complete proof with `satisfies Record<string, Json | undefined>`. Source links, authorship, original ownership and evidence fields are retained.
- The recursive public verifier has an explicit result union. An empty current queue can still inspect a historical publication, but that fallback records only through the historical authority and cannot become a new daily first-publication receipt.
- The private administrator shortfall template passes one defined preview string, with a neutral closed-day fallback for incomplete preview data.

## Focused acceptance cases

| Boundary | Meaningful regression |
| --- | --- |
| Spending claim | Malformed IDs/slots and database errors refuse a provider attempt; a valid receipt still succeeds. |
| Product revision | The original metadata CAS precedes a returned-revision review/publication CAS; absent revisions and manual locks stop mutation. |
| Editorial proof | A detached serializable proof retains source/session evidence and truthful authorship; an unqualified guide stays a blocked draft. |
| Public observation | Historical fallback is bounded to one read and historical receipt authority; current-read failure cannot bypass authority. |
| Email preview | Actual rendered HTML distinguishes first-publication and public-verification counts and renders a neutral missing-day fallback. |

The executed focused run passed 50/50 tests across these five affected suites and the four existing pipeline-worker/runtime/stages/independent-review suites, with zero failed or pending tests. It used the existing Vitest/dependency environment, one worker, 512 MB and no file parallelism; requests were mocked, with no provider operations. The new helper and five test files passed strict lint and formatting. All eleven existing source files passed the exact base-to-candidate lint comparison with zero new findings; unrelated prior debt was preserved.

## Validation and review state

Source sync completed with all 17 expected payload hashes verified at `2026-11-25T06:39:02.100Z` (Desktop Commander process 30192, exit 0). Input payload SHA256: `cee53ffa2aff4a3f53ed4c28c38141863ff29649913db6ef21961b94a49cde92`; prepared patch SHA256: `dd07a6fd6c8b1346b68fcb756e65fff1f037062c21a3da37047a5631e6befa22`.

Run01 stopped at source lint (exit 1): strict helper/test lint passed, but changed typed RPC calls, trailing export blank lines and one hero-expression block produced formatting findings. No Vitest tests ran in that attempt. Its complete raw lint report was copied to `run01-scoped-lint-comparison.json` before the next comparison; `run01-lint-fixes.json` binds the inspected input hashes and surgical formatting fixes. The same call/expression formatting was completed without changing runtime behavior.

Run02 completed successfully (Desktop Commander process 36896; wrapper 30176; focused child 37828). All five sequential steps exited 0. Vitest reported nine passed files and 50 passed tests in 16.45 seconds. The focused child closed at `2026-11-25T06:52:46.332Z`; the final census included known descendants and tinypool workers and returned an empty list. Lease `6ae27c15-79ee-4b31-a453-1a1002d65cad` was released at `2026-11-25T06:52:47.258Z`. Separate process 37700 verified the absent lease and an empty fresh process census. The parent then acquired its next slot.

Both attempt receipts, raw step logs, exact before/after source hashes, test JSON, original sync receipt and executed check scripts are retained in `evidence/r10-article-types/`. `candidate-source-manifest.json` binds 17 tested source files and 20 evidence files; its SHA256 is `372064d6715362bdba4d922bc55b1ad938244f2e9e700905cb7204a822b9be41`.

The independent reviewer has read the prepared source and all added test cases and reports no confirmed new P1/P2 issue; this remains provisional until an exact formatted/tested commit is pinned. No static scanner is presented as independent approval. Final executed evidence will be recorded in `evidence/r10-article-types/` and the shared bus `R10-AGENT04-ARTICLE-TYPES-STATE.json`.

## Integration and live handoff

No migration, flags, provider configuration, budget, package/dependency, MCP registry, authentication or schedule changes are included. This package adds no new database contract; existing compatible Article Brain migrations remain dependencies of the overall feature. Parent integration must run the combined full compiler and required guard on the exact reviewed candidate. Agent05 must retain separate migration/import/deployment/served-identity receipts and signed-in Article Brain acceptance, then observe the actual MYT day; passing source tests cannot establish ten successful live publications.

### Applicable live acceptance steps for Agent05

1. Verify the reviewed integrated SHA at source import, completed Lovable deployment and the served release identity separately; open the authenticated `/admin/article-agent` journey with an approved QA identity.
2. Through the already approved workflow, inspect a real agent-owned draft whose metadata was prepared before review. The skill receipt and publication transition must reference the same returned article revision; a protected manual draft must remain untouched.
3. Inspect the recorded spending claim and provider-start/finish receipts. Failed or uncertain paid attempts stay spent and cannot be silently retried; no real provider call is required by this compiler package's focused tests.
4. For a genuinely eligible first publication, verify its canonical `/blog/<slug>` render, actual sitemap inclusion and successful public-evidence receipt. A historical re-verification must not increment daily first-publication counts.
5. Observe a complete Asia/Kuala_Lumpur day using distinct first-publication IDs and successful public receipts. Record an honest shortfall with quality/capacity/provider causes when fewer than ten qualify; do not manufacture content or relax gates to satisfy the target.

## Skills actually used

| Skill | Invoked how | Applied result |
| --- | --- | --- |
| WorkBuddy hub | Read `C:/Users/joo/.claude/skills/wb-workbuddy/SKILL.md` and the actual catalog. | Selected the installed API Testing Expert; no invented expert capability or installed tooling. |
| WorkBuddy API Testing Expert (Harper) | Read `C:/Users/joo/.claude/skills/wb-expert-api-testing-expert/SKILL.md` in full. | Applied focused functional/error-boundary review to real callers and renderer output; no endpoint coverage, load or production claim is inferred. |

NOT DONE: final pinned independent review, parent combined compiler/guard, coordinated integration, migration compatibility, Lovable/source/runtime identity and live full-day acceptance. Owner action: none.
