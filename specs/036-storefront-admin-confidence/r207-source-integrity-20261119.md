# Spec036 R207 — Source-tree integrity when Lovable cannot expose Git SHA
2026-11-19 MYT · derived P1 follow-up to GitHub #37 · base main 429607749e0f7ca03f9f7f87a6aeb4c2a8de1840.

## /speckit.specify — evidence and user outcome
Lovable builds current GitHub source, but public /version.json returned build=unknown and build_source=unknown on real production. The old committed version.json can contain a stale SHA, which must NEVER be trusted as a fallback. Release auditors need a deterministic independent source snapshot that can be compared against an approved source tree, even if Git metadata and CI variables are absent.
A SHA-256 digest of source inputs is **not a Git commit SHA**, **not a deployed asset bundle hash**, and **not proof the edge runtime runs these exact assets**. Provider's x-deployment-id and runtime QA stay separate evidence.

## /speckit.clarify — nonnegotiable scope
- Preserve the existing build/build_source semantics: trusted GITHUB_SHA/checkout SHA, otherwise unknown.
- Do not interpolate any source contents, secrets, file paths, or arbitrary env variables into a public response.
- The digest calculation must fail CLOSED (unverifiable + digest null) for missing inputs, unreadable files or symlinks.
- A no-git Lovable builder can still hash runtime inputs. Test output emitted to scratch directory must remain isolated from real source.
- Do not touch the deployment, money, DB, authentication, owner articles, or actual source permissions until tested.
- No local Vite production build: project AGENTS.md prohibits it without explicit owner instruction.

## /speckit.plan — architecture
Implement pure Node helper `scripts/lib/source-integrity.mjs` that hashes deterministic path + file length + raw bytes of runtime `src` (excluding generated files, tests and stories) and pinned build inputs at version-stamp time, in codepoint sorted path order. Source files are immutable to this operation; helper returns a schema-versioned digest or an unverifiable state.
`scripts/bump-version.mjs` adds only `source_integrity` to public/version.json, never modifies the SHA. Do not change private generated repo-info export signatures or E2E readBuildSha.
The digest scheme is `ilwir-runtime-source-v1` and the algorithm is SHA-256; to compare, checkout the exact reviewed main and run this same helper, not a GitHub trust-by-assertion.

## /speckit.tasks — red/green + acceptance
- [x] A: read current #37, bump emitter, current tests, AGENTS; verify R206 main/Lovable source exact and no newer bot commit.
- [x] B: pure helper with direct independent tests for consistent hashing, genuine runtime changes, generated/test exclusions and fail-closed absent inputs.
- [x] TDD negative: new emitter field absent from old source; 4/5 helper/emitter tests pass, red emitter assertion confirmed.
- [x] C1: emitter field connected, 6/6 new tests pass including actual gitless builder, existing 7/7 emitter and 12/12 SHA guards green; combined serial 24/24 before no-git addition, follow-up 25/25 those suites. Runtime input digest 2,275 code/config files measured 0.38 s warm on Windows; earlier concurrent test timeouts were worker contention, serial 10 s.
- [x] C2: detached-HEAD test harness reused one disposable checkout (all five original assertions untouched); 5/5 PASS in 13.61s versus prior three 30-second copy timeouts. New6 + emitter7 + SHA guard12 + detached5 = 30/30 targeted checks PASS. Source digest will be reread before PR.
- [ ] D: full 8GB protected guard: first run passed diff/security/lockfile/guard tests but tsc raised TS7016 for new build-only .mjs test import. Added explicit source-integrity.d.mts declaration, now rerun all gates before pushing. GitHub branch/PR expected-SHA merge remains pending.
- [ ] E: import exact GitHub main to Lovable, publish once, verify both domains x-deployment-id and /version.json source_integrity equals independent checkout fingerprint; SHA may still be unknown and must remain labeled.
- [ ] F: authenticated mobile join/payment, hosted GitHub Actions runner, GA4/SEO and all owner annotations remain separate.

## /speckit.analyze — risk controls
Source digest coverage is a snapshot of listed input files, not proof of every generated asset or edge route. Build step must not hash its own mutable generated output. Tests must assert that source changes affect the digest and excludes really are deliberate. A cache or old deployment must not be mistaken for the new source: require observed x-deployment-id matching the sole publish UUID. If builder omits files, report unverifiable, not a hard-coded reference hash.

## Skills used
| Skill | Invocation | Contribution |
|---|---|---|
| spec-kit | Loaded C:\\Users\\joo\\.claude\\skills\\spec-kit\\SKILL.md | Seven-stage issue scope, negative-control test, release tasks |
| code-review | Loaded C:\\Users\\joo\\.claude\\skills\\code-review\\SKILL.md | Standards/spec review checklist and incremental safe change |

## /speckit.implement /speckit.converge
Record tests, diff, source digest from exact reviewed checkout, deployment proof, remaining risks and no-money writes before accepting.
