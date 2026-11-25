# Article Brain R10 — source and validation record

This slice belongs to Agent04. It implements the publication pipeline in
`feat/omnicommerce-04-article-r10`, starting from
`f8946eace3f0bbb878344bcf8122e9a448b978ed`. Agent05 owns migration numbering,
integration, deployment and runtime activation. This file is a source/test
record, not a claim that production has published ten articles today.

## Policy and counting contract

The activated database policy is `2026-11-25.1`, timezone
`Asia/Kuala_Lumpur`. Its default target is **10 distinct, qualified first
publications per MYT day**, across product articles and editorial guides.

| Allowance | Default | Meaning |
| --- | ---: | --- |
| First publications | 10 | Target; never substituted with generation attempts |
| Generation and paid revision reservations | 10 combined | Shared by product and hub writers |
| Paid revisions | 3 | A subset of those same ten writing reservations |
| Independent review reservations | 10 | Separate from writing; no hardcoded slot 1 bottleneck |
| Paid hero reservations | 1 | Source-photo reuse remains free |
| Paid stages per leased tick | 1 | Unique durable tick/charge boundary |
| Publications per tick | 3 | Unchanged, reviewed drafts only |
| Tick planning deadline | 90 seconds | Provider stages start only when their duration fits |
| Worker lease | 3 minutes | Expired/uncertain paid reservations are never refunded |
| Review attempts per revision | 3 | At least one hour between failed retries; each consumes a new daily reservation |

The legacy per-kind editorial fallback remains at five generation attempts
while the new pipeline is disabled. This preserves the previous spending
ceiling during rollout. Once the pipeline is activated, its combined policy
overrides stale per-kind environment limits. Five is not the activated daily
publication target. The admin page hides the legacy allowance panel when the
new runtime is selected.

New agent-owned drafts get a durable, initially unpublished history row.
Existing rows are explicitly marked as having unknown first-publication
history. The first publication event is recorded once. It qualifies for the
target only with active policy, current independent review, current source and
quality guards, an unlocked agent-owned article and indexability. Re-publication,
metadata changes, manually published/nonindexable first events and uncertain
pre-migration history cannot create additional qualifying first publications.
Session stories remain outside this target.

First-event receipts and current published inventory are different evidence.
The existing SEO inventory still reports current public/sitemap eligibility.
Public verification records the observed canonical HTML, matching H1,
description, Article schema, hero reference, robots state and article sitemap.
It does not prove Google indexing, an AI citation, or subsequent uninterrupted
availability of a page or hero resource.

Daily reconciliation reports attempted generation starts, distinct generated or
revised drafts, distinct quality-rejected articles, qualified first publications,
public verification, reviewed/reviewable backlog, remaining writing/review
reservations and exact publication/verification shortfalls. Capacity deficits
are optimistic lower bounds: they assume every remaining attempt passes. They
do not claim that missing source material or provider failures can be solved by
extra spend. Completed-day acceptance also requires an uninterrupted active
database policy window spanning the entire MYT day. A partial rollout day
cannot be accepted as a full observation window.

Unpaid/deferred ticks persist categorical stage/budget diagnostics and finish
time, including lack of source candidates, missing gateway configuration and
insufficient remaining request time. A cron acknowledgement is not a daily
publication receipt.

## Runtime changes

The existing authenticated article hook enters a leased coordinator. The
database alternates available generation and independent-review stages, gives
the bounded hero stage an opportunity, and keeps maintenance available. Review
completion no longer returns before pending publication. Public probes and free
hero maintenance failures no longer unconditionally postpone writing.

Editorial generation saves a draft and its exact source/quality snapshot. A
separate request reviews that unchanged revision. Publication uses a new SQL
gate as well as compare-and-swap and ownership checks. Failed receipt writes
are recovered from a bounded valid draft queue. Already-published receipts do
not occupy the head of the pending-publication queue. Product source/version
fences, canonical producer consumption, manual locks, backup-before-revision,
readiness checks and existing publication protections remain in place.

The original plain-language pass makes bounded phrase edits while retaining
numbers, links, quoted material and fenced code. Its source/result digests and
remaining style findings are saved. Remaining findings block publication;
fresh review also sees the headline, FAQ and SEO text. This is an original,
bounded implementation, not a claim that an upstream Humanizer or a complete
external no-AI-slop package was installed or executed. Existing product-only
link restrictions and the reviewed editorial reference registry remain narrow;
unverified external sources are not silently permitted.

Writing input is capped at 100,000 string-length units per attempt. Product
output is capped at 6,000 tokens; editorial output at 8,000. Review evidence is
capped at 65,000 string-length units and review output at 1,000 tokens. With
ten combined writing attempts and ten reviews, the maximum configured text
completion allowance is 90,000 tokens/day (the all-hub upper bound), plus the
separate one-image allowance. Actual provider token usage is retained when
returned and internally coherent. No monetary total is inferred from absent
billing data. Rejected, failed and uncertain reservations remain spent.

## Dependencies and activation order for Agent05

Candidate: `specs/omnicommerce-agent04-growth/article-pipeline-policy.sql`.
It is a forward-only, transactional candidate, default disabled. It does not
install another cron, create customer sends or apply itself to production.

Dependencies are the existing article daily-slot/hero ledger; article product
event and backfill receipt migrations; the actual Agent02 canonical producer;
Agent04 canonical consumer; `article-source-fence.sql`; and
`article-skill-receipts.sql`. Do not apply the new candidate in place of those
dependencies. Preserve Agent05's reserved migration numbering and apply only
reviewed exact bytes once.

1. Integrate source and candidate SQL, run the shared exact-source gates and
   reserve/apply the forward migration through Agent05.
2. Deploy the matching worker/UI source with the pipeline disabled and verify
   schema/RPC compatibility. The SQL also rejects legacy direct paid inserts
   once the combined policy is active.
3. Confirm the existing hook's cron authentication, canonical-event and skill
   dependencies. The runtime requires `ILWIR_OMNI_CANONICAL_EVENTS_ENABLED=1`,
   `ILWIR_ARTICLE_SKILL_REVIEW_ENABLED=1` and
   `ILWIR_ARTICLE_PIPELINE_ENABLED=1`. Dry run remains respected.
4. Review the operator-owned JSON policy and enable both `enabled` and
   `pipeline_enabled` in `omni_article_skill_policy` only after compatibility.
5. Adjust the **same** existing authenticated schedule to 15-minute ticks if
   approved for rollout. Ten new articles need at least twenty paid stages
   before retries and final public probes; an hourly cadence leaves little
   recovery room. Faster scheduling does not increase the daily paid caps.
6. Observe the hosted runtime and a complete MYT day. Compare first publication
   receipts, exact live HTML/sitemap observations and daily reconciliation.
   Do not declare runtime acceptance from unit tests, fake fixture content,
   manual/legacy publications, schema application, a deployment log or an empty
   successful cron response.

The actual budget can still be insufficient after quality rejection, source
expiry or legacy backlog reviews. Use the explicit shortfall and capacity
fields to choose a qualified backlog or a separately approved future policy;
never reduce review, source, readiness or style gates to fill the target.

## Skills and source instructions consumed

Read `wb-workbuddy`, actual `wb-expert-seo-expert`,
`wb-expert-search-term-analyst`, `wb-team-seo-content-team`, and the repository
`ilwir-article-engine` instructions. Used their factual-source, intent,
independent-review and quality requirements; this does not claim a full content
team generated or reviewed live articles this session. Spec038 authoritative
files were read from the Agent05 worktree, and SpecKit path resolution succeeded
without persisting a feature override. Shared `AGENTS.md`, `HANDOFF.md` and the
main requirements ledger were deliberately left to the root/integration owner.

## Validation status

The final exact-source unit/native results and candidate checksum are appended
below after the coordinated test slot. No local production build, production
DDL, provider generation or customer send is part of this child task.

## Proposed shared policy text for root

Replace active publication-cadence text with: “Article Brain targets at least
ten distinct, source-backed, independently reviewed first publications per MYT
day; default versioned target ten. Generation/revision, review and hero budgets
are separate bounded allowances, with revisions included in the combined
writing allowance. Paid attempts, generation, rejection, publication and public
verification are separate receipts. Failed sources/quality/independent review
never become publication permission. Report actual shortfall and observation
window; acceptance requires a complete MYT day and exact public evidence.”

Keep legacy five-attempt fallback descriptions explicitly historical/disabled
once the new policy is activated; do not replace the combined ten-writing cap
with ten attempts for each lane.

### Frozen source verification, 2026-11-25 UTC

- Consolidated focused Vitest: **12 files / 68 tests PASS**, one worker,
  `--project unit --maxWorkers 1 --minWorkers 1`, Node heap bounded at 512 MB.
  Final invocation started 00:10:02 UTC, completed exit 0, Vitest 11.76 seconds
  (Desktop Commander process 45436). No real provider or customer request.
- Syntax-only TypeScript transpilation: **26 changed/new TS/TSX files,
  zero syntax errors**. This is not full TypeScript semantic validation.
- Existing R217 source/output and R221 SEO evidence checks still pass. Three
  static assertions were updated for the extra leased argument and new dashboard
  title; source/readiness/hero protection assertions were retained.
- The independent-review helper tests reject oversized evidence before a
  provider-start receipt, preserve measured usage and reject truncated or
  invented provider verdict fields without a second automatic call.
- `git diff --check` passed at the source checkpoint.
- Candidate SQL SHA-256 after the approved ownership-history correction:
  `f26b1b0e2f510998a1858abd57b3c55ffe24ff7efad3d772274147273d5f2b9f`.
- Native fixture is prepared at
  `scripts/test-omnicommerce-article-pipeline-native-pg.sh`. At this checkpoint it
  has **not run**: atomic `wx` lease acquisition refused occupied Agent02/Agent05
  heavy-validation slots. No foreign lease was overwritten or removed and no
  native test database was created. The fixture must pass before activation.
- A self-review found and corrected an ownership-history edge: a tracked draft
  that becomes manual before first publication must record that first event as
  unqualified. A manual -> publish -> withdraw -> auto -> republish SQL regression
  is included; no later publication may reclassify that article as new.
- Independent pinned-range review, full exact-candidate guard, off-machine build,
  migration application, hosted cron evidence and complete-day public acceptance
  are still root/Agent05 gates. This checkpoint claims none of those outcomes.

### Runtime SEO package boundary

Existing system prompts name `blader/humanizer v3.1.0 (MIT)` and the repository
article-engine instructions refer to a `humanizer` skill. Those labels alone do
not establish an audited upstream commit/license or an executable skill adapter.
This child did not fetch/pin/reuse code from `AgriciDaniel/claude-blog`,
`Illyism/seo-skills`, `HeyPuter/everything` or `blader/humanizer`, and does not mark
that broader brief requirement complete. The actual new runtime behavior is the
original bounded editing/style pass plus the separate evidence review described
above. Complete capability mapping, source/license pinning, broader citation and
internal-link support, decay/refresh, localization and upstream integration
remain explicit integration work rather than being inferred from prompt text.

### Independent review correction: abandoned review recovery

The independent review of `754665521cc2f65eb463915ab3e9fce5793c4199`
found that an expired `reviewing` receipt could be stranded when generation was
exhausted: stage selection saw no queued review, while recovery was reachable
only after selecting the review stage. Bounded recovery now runs under the
singleton lock before stage selection. The original paid reservation remains
consumed, retries retain their one-hour delay and per-revision attempt limit,
and a later eligible tick can claim the recovered review.

The native fixture now exercises a sole abandoned review after writing is
exhausted, maintenance during backoff, unchanged retry availability on repeated
ticks, and a successful later claim with a distinct charged reservation. Native
execution is still pending the coordinated owner release at this checkpoint;
this is a prepared behavioral regression, not a claimed passing result.

Candidate SQL SHA-256 after this correction:
`7d75349a1c01ccbdbcbef0b3a5a7eb1450983e6b3b929f2d85bc39892554e2d4`.

### R10-ARTICLE10: independent review corrections and native proof

Requirement binding: **R10-ARTICLE10**, appended by Agent05 to the preserved
original 778 requirements (783 total at ledger source
`67cd3e9ac25dd50e8c3035f331b051e319812255`; associated tasks T035–T045).
This scoped receipt does not edit or replace that authoritative inventory.

The second independent-review finding was a recovery queue starvation case:
three older missing/unready/stale product sources could occupy the bounded
pending draft prefix indefinitely. The pending-product RPC now uses a durable
keyset, inspects at most 30 owned drafts per call, validates the current exact
source binding, and returns at most three eligible drafts. Busy, missing,
stale and subsequently readiness-blocked entries still advance the cursor;
manual ownership remains excluded. End-of-scan wraps a later tick to the start.

The final isolated native fixture **passed on PostgreSQL 17.6, exit 0**,
2026-11-25 **00:33:42.025688–00:33:43.098336 UTC**. It used a new temporary
cluster, TCP `127.0.0.1:40389`, 16 MB shared buffers, ten maximum connections,
and disposable database `omni_article_pipeline_r10_6`. The exit trap stopped
the server and removed its own temporary cluster. The occupied Windows heavy
lease and production databases were not used.

The engine was the existing Agent05-reviewed source build, not a new install.
`postgres --version` and SQL `SHOW server_version` both identified **17.6**;
the PostgreSQL source archive SHA-256 was
`e0630a3600aea27511715563259ec2111cd5f4353a4b040e0be827f94cd7a8b0`.
The first local rehearsal caught two PL/pgSQL `CASE` operands needing
parentheses inside `IF`; both were corrected before the green rehearsal.

The native run exercised these assertions against the actual producer,
consumer, source-fence and independent-review SQL dependencies:

- Two independent database sessions competing for one tick lease and one paid
  reservation, with exactly one winner for each.
- Ten distinct generated fixture drafts, ten paid review receipts, ten first
  publications and ten public-evidence receipts; paid generation/review
  exhaustion and a live-day acceptance verdict of false.
- Manual first publication followed by withdrawal and automatic restoration,
  pre-migration unknown history, republishing and transactional rollback.
- Current hub source, independent review, stale revision rejection, passed
  receipt publication, and exclusion of published hubs from the pending queue.
- Abandoned review recovery after writing exhaustion, retained paid attempt,
  one-hour backoff, unchanged availability on an intervening maintenance tick,
  and later retry using a distinct paid reservation.
- Three older ineligible product drafts before a valid missing-receipt draft;
  the valid draft is returned, manually locked fixtures remain excluded, and
  the durable cursor wraps after the scan ends.
- UTC16:00/MYT midnight and complete-day observation-window reconciliation,
  provider-start replay refusal, uncertain-call retention, legacy paid-insert
  refusal, authenticated RPC denial and malformed-policy rejection.

Exact green candidate SQL SHA-256:
`176ae8b4e8fb97cfd89fb8ccb28b738fe51843a0816cabc03a2bdc75132d984c`.
Exact fixture script SHA-256:
`923db51238d00b65aab19e2e29f934b760525014c14baf91e82b6378d0877472`.
Native log SHA-256:
`9947dbc8c0147078a1a29bf2ce958e152b457eb41fb5cc2391a2e80c5e8f2e53`.
The machine-readable source manifest and log are retained in the task evidence
directory `article-native-evidence/` and were handed to the integration owner.

Reproduction uses the committed native script with
`ILWIR_ARTICLE_PG_BINDIR` pointing to an approved PostgreSQL 17.6 binary
directory, `ILWIR_ARTICLE_PG_TRANSPORT=tcp`, an unused
`ILWIR_ARTICLE_PG_PORT`, and the exact Agent02 producer checkout as its argument.
The fixture now creates an isolated cluster itself; its service role reproduces
the production BYPASSRLS role while the RPC ACL checks remain in force.

These are database pipeline fixtures with deterministic article/provider
evidence, not live writing quality, provider charges, public HTTP observation,
deployed cron behavior or complete-day production acceptance. The 68 focused
unit tests remain the exact TypeScript checkpoint result; this follow-up changes
SQL, native fixture and evidence only. Final independent review and root/Agent05
integration/release gates still apply.
