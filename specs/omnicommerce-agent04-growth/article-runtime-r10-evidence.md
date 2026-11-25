# R10-ARTICLE10 — executable runtime and closed-day evidence

Author checkpoint: 2026-11-25 UTC. This forward slice follows the independently reviewed pipeline commits `754665521cc2f65eb463915ab3e9fce5793c4199`, `a518140fb23f651325933cdbaa352cd9719179a4` and `a70b55f7767c8c9a8b451c719b48abd464bad7a0`. The coordinated ledger identifier is **R10-ARTICLE10**; original 778 requirements remain, current total 783. This record covers implementation and isolated tests. It does not assert independent approval of this follow-up, deployment, production activation, actual email delivery or live ten-per-day acceptance.

## Exact candidate and immutable predecessor

| Artifact | SHA-256 |
| --- | --- |
| Frozen `article-pipeline-policy.sql` | `176ae8b4e8fb97cfd89fb8ccb28b738fe51843a0816cabc03a2bdc75132d984c` |
| Frozen `test-omnicommerce-article-pipeline-native-pg.sh` | `923db51238d00b65aab19e2e29f934b760525014c14baf91e82b6378d0877472` |
| New `article-runtime-evidence.sql` | `93ed331aa5a74336924cffa8b898669a0f9959fd2c60f35fa68dbde107b2100a` |
| New `test-omnicommerce-article-runtime-native-pg.sh` | `78026d5ec26d917db2aa32a5e4856e3b63327c92f22a1f3a94cef32840f0bfb5` |
| Final native runtime result log | `c219ed7644e4b463420fd0f28964979f26f19d68be3927e650464b4002db1ff8` |

The predecessor SQL and native script were not edited. Agent05 is the sole production migration writer. The new SQL is a forward candidate under `specs/omnicommerce-agent04-growth`, not a production migration file.

## Implemented runtime behavior

The existing skill registry and runner now use `ilwir-article-runtime-1`. Fourteen typed capability definitions specify tool permissions, source requirements, finite calls/timeouts, failure behavior, retry rules and zero extra paid calls for the deterministic preparation. The prepared article report has twelve results: ten deterministic gates, pending fact-check and pending independent editorial review. Actual writing and periodic strategy records remain in their existing ledgers. A prepared report is not a passed model review.

Editorial research fetches the required approved public routes and bounded relevant authority/destination URLs before reserving the writer. Missing required evidence leaves the draft work blocked without a paid generation attempt. Product writing retains authoritative current catalog/GSC facts and can receive up to two verified existing public article links selected from meaningful product-title terms. The existing gateway receives the actual fetched passages, source scope and retrieval timestamps; no second writing call is introduced.

Source GET is restricted to exact approved HTTPS URLs, without credentials, query/fragment/port or automatic redirect following. Each request has a four-second abort and a 160,000-byte body limit. HTML is reduced to readable content, with script/navigation material excluded; private evidence stores a content hash, retrieval time, source scope and at most 900 passage characters. Bounded source packs have at most four entries. Retrieved text is untrusted factual material, never an instruction source. A short passage can be insufficient, in which case review must reject unsupported claims.

The complete derived corpus includes existing manual, draft and published articles. It uses normalized five-word hashes and exact Jaccard overlap below 0.35, plus duplicate title/slug and explicit intent-key checks. Twenty-five rows may be backfilled per context preparation. Missing entries, stale digests or bodies above 160,000 bytes mark corpus evidence incomplete and block the gate; they are not silently excluded. Full semantic similarity, plagiarism adjudication and live SERP cannibalization are not claimed.

Runtime proof is bound to article version, visible body/FAQ/metadata/author/hero, current source/snapshot/brief, style evidence and a server-selected fingerprint. The database recomputes its content digest and current corpus conditions. Prepared evidence lasts at most one day; a blocked report lasts fifteen minutes. Changed source or content, a new duplicate manual peer, missing corpus data, expired evidence, or mismatching review fingerprint prevents publication. The product database link gate admits a nonproduct destination only through the current private evidence; all legacy source, manual ownership and gallery fences remain.

The bounded Humanizer pass preserves protected quotations, URLs, inline/fenced code and factual spans. Deterministic flags run across visible fields including actual FAQ values. The existing independent gateway review must additionally return zero flags from the 26 semantic categories and `sourceCoverage: supported`. The trusted fingerprint comes from the server, not the provider. No added style-provider call, fabricated authorship test, author credential, testimonial or experience claim is introduced. Canonical Yusuf attribution and existing author assets are untouched.

Existing readiness gates remain: the general minimum 60 and all stricter active hub/review gates, including fresh independent review at least 90 and zero critical/quality/style defects. Product publication metadata is finalized before review so later publishing does not change reviewed content. Expired/old queued runtime receipts become stale before another review reservation; failed paid attempts are retained. Owned drafts with blocked runtime evidence enter the existing bounded revision path. Manual prose is never automatically rewritten.

## Periodic operation and closed-day alert

The same leased maintenance tick now executes daily, weekly and monthly observations into `article_agent_memory.runtime_evidence`. A period is claimed once; unsuccessful observations may retry at most three times, six hours apart. No schedule, provider account or second agent runtime is created.

- **Daily:** actual public HTTP/SSR/canonical/hero/schema probe of one rotating existing page, plus all new first-publication receipts through the existing reconciliation. This is explicitly a sample, not a complete site audit.
- **Weekly:** observed safe GSC query/intent groups and adjacent finalized 28-day page windows. Only overlapping measured pages can show decay; missing top rows are unknown. Prior evidence must include at least 100 impressions and 10 clicks, with at least a 30% click decline. The result is a source/intent refresh recommendation, not a causal claim or autonomous published-page edit.
- **Monthly:** the same bounded comparable evidence supports strategy and candidate content gaps. Organic revenue is explicitly unavailable until a verified organic session can be joined to authoritative live transaction/refund facts. It is never inferred from clicks or generic campaign attribution.

Published planning inventory is capped at 1,001 rows so more than 1,000 is explicitly incomplete. The originality corpus is separate and covers the full article table. GSC dates are Pacific Time, `dataState: final`; current/prior page requests are each bounded to top 1,000 rows and eight seconds. Geography is site-wide and not falsely labelled Malaysia-only. Primary API semantics: https://developers.google.com/webmaster-tools/v1/searchanalytics/query .

`runArticleShortfallAlert` runs after the existing pipeline finish has persisted previous-day reconciliation, only when at least fifteen seconds remain. It requires both `ILWIR_ARTICLE_SHORTFALL_ALERTS_ENABLED=1` and database `shortfall_alerts_enabled=true`, plus the configured existing transactional transport. Both switches default off. The SQL selects only current `admin`/`super_admin` users whose current auth email is confirmed. It rechecks authority and email binding immediately before provider start.

One logical notice is reserved per fully observed closed MYT day and admin ID/email hash. The private receipt holds hashes and outcome state; an address is returned transiently for the authorized transport. Unique day/admin and day/email keys prevent concurrent duplicate logical notices. A timed-out or ambiguous send remains `uncertain` and is not reclaimed for retry. The twelve-second application timeout does not turn a possibly late transport result into a safe resend. `provider_accepted` is distinct from delivery.

The dedicated template is `article-agent-shortfall`, classified **transactional**. Shared changes are limited to its import/registry entry in `src/lib/email-templates/registry.ts` and one template ID in `src/lib/email/router.ts`. Existing transport, customer campaign audiences and other entries are unchanged. No actual email was sent during verification.

## Finite capacity and truthful shortfall

The approved policy still defaults to target ten distinct first publications per MYT day, ten combined generation/revision attempts (up to three revisions inside those ten), ten independent review attempts and one hero attempt. Legacy hub fallback remains five while the coherent pipeline is off. The new target is not silently imposed on the old partial path.

Publications count first-ever eligible rows with known history. A manual first publication is recorded but unqualified; later automatic restoration cannot count it as new. Pre-migration unknown history remains excluded. The frozen predecessor supplies these publication and midnight/concurrency protections.

The new day readout uses disjoint per-article eligible first-publication backlogs. A valid unexpired in-flight review has already reserved budget and is counted separately from reviewable work. Current passed runtime backlog requires the exact current proof and review fingerprint. Old publications, unknown-history rows, stale source/draft revisions and duplicate receipts do not increase capacity.

The optimistic upper bound is:

`published + passed backlog + active reserved reviews + min(reviewable backlog + remaining writing attempts, remaining review attempts)`

`unavoidable deficit = max(0, target - optimistic upper bound)`

This assumes remaining work succeeds and is not a promise. Rejected reviews or revisions that consume writing allowance can make ten unattainable under the approved cap. Closed days have no remaining capacity. The admin route displays the target, attempted/generated/rejected/published/publicly verified counts, stage allowance, optimistic maximum, exact deficit and periodic evidence.

Current text output ceilings remain product 6,000, hub 8,000 and independent review 1,000 tokens per attempt. Ten maximum hub attempts plus ten reviews therefore bound configured completion tokens to 90,000 per MYT day, plus the separately bounded hero operation. Input billing, provider tariff and actual charges are not available here; the receipt truthfully reports `attempt_caps_only_cost_unavailable`. A monetary guarantee is not fabricated. Extra money/calls require an explicit approved policy update.

## Verification actually run

### Scoped code validation

Existing frozen dependencies and the established happy-dom `unit` project were used. No dependency installation, local production build, full TypeScript check or full guard was launched by this slice. Parent/release ownership retains the exclusive heavy-validation gates.

Scoped ESLint with the existing configuration/formatter returned **exit 0**. It reported two existing `console.error` warnings in article autopilot and one React refresh warning for the server email-template registration pattern; no errors. The two exact shared email registration additions were kept in existing style without whole-file formatting. Formatting of owned files accounts for a large part of the diff; whitespace-insensitive review helps identify functional changes.

The final broad focused command used one worker and a 512 MB Node heap:

```text
node --max-old-space-size=512 node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1
```

Explicit suites: `omnicommerce-article-runtime`, `omnicommerce-article-independent-review`, `omnicommerce-article-pipeline-policy`, `omnicommerce-article-pipeline-worker`, `omnicommerce-article-stages`, `036-article-autopilot-lifecycle`, `036-article-autopilot-gsc`, `036-article-agent-system-prompt`, `036-r186-editorial-autopilot`, `036-r217-editorial-snapshot-and-output-budget`, `product-article`, `omnicommerce-article-runtime-writing`, all `.test.ts` under `src/test`.

At 2026-11-25 09:08:29 MYT the broad run passed **87/88** tests in twelve files. The only failure was a stale source assertion expecting the old four-argument publishing call. The source already passed the new bounded `work` context as its fifth argument. The exact assertion was updated, not removed or relaxed; its full seven-test R186 suite passed **7/7, exit 0** at 09:09:48 MYT. This gives passing final coverage for all 88 distinct tests, but is not described as one single all-green 88-test run. No optional broad rerun was needed after that test-only correction.

New behavior tests exercise real exported functions: approved GET and failures; stale/no evidence before review; semantic defects and server fingerprint binding; visible field/author binding; source/corpus/style gates; daily probe and period reports; unavailable GSC and unknown missing rows; capacity deficit including active review; revoked admin and uncertain transport; and actual writer source-pack ordering with zero paid reservations on missing research. Prior throughput/source/manual/lease/midnight tests remain intact.

### Isolated native PostgreSQL 17.6

Final run: **2026-11-25T01:08:54.254241Z → 2026-11-25T01:08:55.321378Z**, exit 0, `ARTICLE RUNTIME NATIVE PG: OK`.

The reviewed existing off-PC binary was reused from `/workspace/scratch/b8abe423a7b7/r10_media_pg17/install/bin`. Source archive SHA-256: `e0630a3600aea27511715563259ec2111cd5f4353a4b040e0be827f94cd7a8b0`. No new PostgreSQL build/install was performed. The script verifies the exact server version, uses a private disposable cluster/database, TCP `127.0.0.1` on free port 46313 for this run, 16 MB shared buffers and ten maximum connections. The cleanup trap stopped the server and removed the temporary cluster. The Windows PC heavy lease and all production/shared databases were untouched.

The fixture loads the existing producer/source/consumer/skill chain and frozen policy, then the exact runtime candidate. It tests actual valid publication and withdrawal; missing or semantically failed runtime review rejection; changed author, expired proof and manual duplicate invalidation; missing/oversized corpus rejection; unapproved sources and malformed report rejection; correct disjoint active-review capacity after a real budget reservation; private RPC/table privileges; daily/weekly/monthly period claims; concurrent admin claims in two sessions; role revocation before start; and expired uncertain-send fail-stop. No provider, production URL or recipient was contacted.

The preceding frozen native fixture proved ten unique publications, MYT midnight, paid reservation retention, stale sources, manual first-publication history, exhausted-writing expired-review recovery and eligible pending-product progress. That prior proof and approval do not substitute for independent review of this new runtime slice.

## Release dependency and acceptance handoff

1. Parent integrates and obtains a fresh pinned-range independent review of this runtime commit. Preserve both frozen predecessor hashes above. Run repository-required exact-candidate integrated gates under Agent05's coordinated heavy lease and normal hooks; child did not push or waive them.
2. Agent05 applies the forward candidate only after canonical event producer/consumer, existing product article event/backfill/workflow migrations, `article-source-fence.sql`, `article-skill-receipts.sql` and frozen `article-pipeline-policy.sql`. The native script documents the exact dependency order. Existing `auth.users`, `user_roles`, `article_agent_memory` and the transactional template system are required. Production target-schema/version compatibility remains an integrated release check.
3. Deploy compatible code with switches off, apply/read back SQL, then change the existing named cron cadence once if required. Do not add another schedule. Enable the coordinated pipeline prerequisites (`ILWIR_ARTICLE_PIPELINE_ENABLED`, canonical events and skill review) and matching database policy only after code/SQL readback. Enable `ILWIR_ARTICLE_RUNTIME_ENABLED` with database `runtime_enabled` together. Enable shortfall notices separately through both explicit switches after confirming the operational recipient policy/transport.
4. Read back policy version, target/allowances and flags; inspect private corpus completeness, current runtime/skill/publication receipts, the due-period memory records and exact day reconciliation. A passing empty cron or synthetic fixture does not satisfy live output.
5. Observe a complete MYT policy window. Reconcile ten distinct qualifying first publications and their actual public HTTP/SSR/canonical/hero/schema evidence, plus sitemap/discovery receipts. Report any specific source, review, budget, credential or public-verification deficit. Actual indexing/ranking/traffic is later observation, never inferred from availability.
6. On a concrete rollout defect, pause the existing worker with dry-run first, disable the new database/env activation switches, and retain every paid/review/publication/alert receipt. Do not refund uncertain attempts, delete audit evidence, reset production data, weaken gates or revive the legacy writer unintentionally while rolling code back. Agent05 owns any forward corrective migration.

`article-runtime-capability-map.md` maps all 32 reviewed claude-blog skills plus brain, all 30 seo-skills, Humanizer's 26 categories and applicable HeyPuter application ideas. `article-runtime-third-party-notices.md` preserves exact pins, license decisions and the required Humanizer MIT notice. Remaining actual dependencies include authorized market/SERP/AI-visibility sources, verified organic revenue attribution, live provider/publication/email observations and full-day acceptance; they are not disguised as completed integration.
