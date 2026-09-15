# ILWIR SPORTS - Release Evidence

## Current read-only checkpoint - 2026-09-15

- Candidate local HEAD and pushed feature SHA: `9a0b3bf67d113b56ff3abfa3b92d3366d08af905`.
- `origin/main`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`; main was not changed.
- Read-only live counts: products `12` / active `4`, variants `45`, orders `59`, paid orders `9`, memberships `6`, billing intents `46`.
- Read-only live schema confirms `sessions.gender` but no `sessions.gender_restriction`; the live `join_session` routine still selects the absent column. This is a live failure, not a source-only suspicion.
- Migration history has no rows for `20260914040000`, `20260914090000`, `20260914163500`, `20260914200000`, `20260914210000`, or `20260915100000`.
- Live privileges confirm `create_notification` is service-role-only and authenticated `restock_order_items` execution is still present.
- Current focused source evidence: 7 files / 81 regression tests, plus the admin article publish gate at 3/3. The guessed `admin-shell-root`, `admin-store-surface-state`, and `admin-store-mutations` filenames do not exist; the real admin/store coverage is distributed across the named `admin-*`, `store-*`, and `mcp-store-*` suites.
- Static Store admin inventory found handlers, mutations, or route links for the listed controls. It does not prove deployed input/output behavior.
- NOT PROVEN: owner SQL application/postchecks, deployed admin/store browser journeys, deployed TestSprite, fresh sandbox settlement, HitPay live cutover, and FCM device delivery.
- OWNER BOUNDARY: no production SQL, Lovable publish, or main merge/push.

## Latest source checkpoint - 2026-09-15

The club/chat convergence fix is committed at
`4fa3f9661bf00ada0cbbeb87cd9500db2feb0072` and the same SHA was verified on
`codex/commerce-kernel-convergence` with `git ls-remote`.

- Focused club/chat/section suite: `6` files, `85/85` tests passed.
- TypeScript: `npx.cmd tsc --noEmit --pretty false -p tsconfig.json` passed.
- `git diff --check`: passed.
- Source boundary: access, blocks, messages, and mute reads use the caller
  client; service-role use is limited to channel control metadata/provisioning
  and display-only profile columns.
- NOT PROVEN: owner application of the club-chat migration, deployed room
  reachability, or live PostgREST/RLS behavior.

## Current convergence checkpoint - 2026-09-15

This section supersedes the historical snapshot below for the active
`ilwir-final-0915` candidate. Source checkpoint:
`5ba6963e170bdcd28bda8544c1d5387fa328ef1e`.
The pushed feature tip is `6552972142ec3b257064039a37475b73fac8ec87`.

- Full unit: `788` files passed, `19` skipped; `7,038` tests passed, `172`
  skipped; exit `0`. The skipped cases are the existing Docker/HitPay
  server-proof tests.
- TypeScript: `npx.cmd tsc --noEmit --pretty false -p tsconfig.json` passed.
- Production build: `npm.cmd run build` passed through Vite client/SSR and
  Nitro Cloudflare generation with the repository's 8 GB heap.
- Live recheck: migration-history queries for the six release migrations
  returned no rows; live `sessions.gender` exists while
  `gender_restriction` does not; live `join_session` still references the
  retired column; authenticated `restock_order_items` execute remains.
- Not proven: owner SQL application/postchecks, deployed browser/TestSprite
  journeys, fresh sandbox checkout settlement, live HitPay cutover, and FCM
  device delivery.
- Boundary: no production SQL, deploy, Lovable publish, or main merge was
  performed.

Snapshot: 2026-09-12. Canonical main is `50e31e66b4fcb37bec3bd63d0422f27ac986f8de` (Lovable 4 security fixes);
the reviewed local candidate is `codex/wave0-convergence-0912` at source
checkpoint `b4d76f9bf` (merged `50e31e66b`, 10/10 security authorization tests, HitPay mock fixtures aligned). The latest full local
unit run reached 6,694 passed and 172 skipped across 748 passed and 19 skipped
files, with one existing build-version-emitter timeout under suite load; its
isolated rerun passed 7/7. This is source/test evidence, not deployed or
live-schema proof.

The current bounded Store wave adds fail-closed existing-product pre-reads,
public-catalogue-only wishlist product resolution, caller-owned review
eligibility, unavailable wishlist rendering, and importer/feed negative controls.
Its targeted Store/MCP selection passed 396 tests with 27 intentional skips.
The migration and catalogue harnesses passed locally against disposable/partial
fixtures only; no production SQL, deploy, or live role probe was performed.

| Area | Code | Local test | Database/provider | Browser/deploy | Status | Blocker |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline and CI | current GitHub main observed; PR #1 diff reviewed read-only; candidate is ahead of main | direct TypeScript passed; direct Vite/Nitro build passed | not applicable | PR head has 16 failed runs; sampled Typecheck, Vite Build, and RLS jobs have zero steps | YELLOW | obtain an executable CI run before merging PR #1 |
| Store catalogue | public view reader, explicit projections, and defensive related-content rendering exist | focused Store/MCP/public-club gate: 32 passed | live admin probe resolves the view but receives permission denied; browser-role access unknown | historical telemetry reports schema-cache miss | RED | test anon/auth list and PDP against the deployed build |
| Store admin | role boundary and overview function exist; current source projects `paid_at`; Store staging/schedule/analytics/offers, rollback-preview, product/import diagnostic, feed, and generated-output reads fail closed; Audit, Products, Settings, and Bundles surfaces now expose failed reads; publish/draft rollback is verified; truncated order totals fail closed | Store hardening gate: 102 passed; projection gate: 14 passed; MCP read-failure gate: 11 files / 60 passed; current Store/MCP/UI gate: 62 passed / 27 skipped; integrity/read gate: 9 passed; direct TypeScript passed | live orders projection evidence is historical and still lacks current candidate proof | `/admin/store` telemetry still reports the old deployed query; current candidate is not published | RED | publish/revalidate deployed SHA and current admin response |
| Importer | pipeline present; PR #1 reviewed and integrated on the feature branch (`b94810e01` + `1bfd04f5c`); Apify bulk path preserves missing titles and excludes them from draft creation | importer/MCP gate: 11 files, 80 passed; negative-control batch: 5 files, 44 passed; Apify truth gate: 4 files, 17 passed; full unit gate green | live marketplace extraction not proven | Lovable source remains on main; feature not published | YELLOW | owner/runtime proof for real marketplace extraction and draft persistence |
| HitPay purchase | sandbox path exists in source | historical proof is recorded, not rerun now | sandbox order evidence exists historically | current deploy SHA not independently matched | YELLOW | fresh deployed sandbox proof |
| HitPay live cutover | owner-only runbook exists | no live test | live keys and mode untouched | no live approval proof | BLOCKED_EXTERNAL | owner authorization and provider readiness |
| Refund | refund rail and tests exist | historical focused tests exist | live duplicate/refund inventory proof absent | not rerun | YELLOW | targeted runtime proof |
| Membership | billing path exists | not rerun in this wave | lifecycle proof absent | not rerun | YELLOW | sandbox membership journey |
| Flex League | existing models and functions exist | not rerun in this wave | player/match lifecycle not proven | not rerun | YELLOW | controlled lifecycle proof |
| Team League | existing wizard and fixture code exists | not rerun in this wave | teams and fixtures not proven | not rerun | YELLOW | controlled lifecycle proof |
| Tournament | existing engine and regression tests exist | not rerun in this wave | full progression not proven | not rerun | YELLOW | controlled lifecycle proof |
| MCP | manifest and tools now use the admin-only fixed-shape metadata RPC; public catalogue consumers use explicit views; Store admin and customer reads reject partial data; product/import diagnostic paths preserve read-failure semantics; audit readers include all current writer entities; write rollback is verified | boundary, manager, overview, catalogue, hardening, 11-file read-failure, and 2-file integrity/read contracts passed; full unit run has a suite-load timeout classified separately | owner must apply and verify the admin RPC/view grants | historical live connector returned `Invalid schema: information_schema`; current deployed behavior not revalidated | RED | owner applies migrations, reloads PostgREST, then runs direct anon/auth/service-role probes |
| FCM | signed-action and registration code exists | no device run | device delivery not proven | no physical-device proof | BLOCKED_EXTERNAL | device/background evidence |
| Email | templates and server paths exist | not rerun | inbox delivery not proven | no inbox delivery proof | YELLOW | provider and inbox evidence |
| AdSense | source checks exist | not rerun | account approval external | no account Ready proof | BLOCKED_EXTERNAL | publisher approval/CMP evidence |
| UX and seven tabs | route/component inventory exists; admin shell now excludes customer Playbook overlay; profile hydration read is deferred; Articles list status transition is server-owned; Store admin failure states are explicit on the current source | unit project: 6,694 passed, 172 skipped; one existing suite-load timeout, isolated 7/7; focused Store/MCP/UI gate: 62 passed / 27 skipped; admin shell/root gate: 10 passed; profile hydration gate: 7 passed; Apify truth gate: 17 passed; Articles transition gate: 3 passed | not applicable | Chromium Storybook project exits with ICU descriptor error; deployed Store observation showed the pre-fix overlay defect, profile React 418, and Articles publish failure; candidate is not deployed | YELLOW | publish a candidate and perform independent multi-width admin/customer QA |

## Probe limitations

The ilwirsports schema-list connector currently fails while reading
`information_schema`, so its result cannot certify live columns. Direct admin
selects can read `orders`, but the same connector is denied on the public views.
The next Store task must use the real browser roles or an owner-run SQL probe for
the public access matrix. The normal npm `prebuild` wrapper is also not portable
to this Windows host because it assumes `bash` and `true`; direct Vite/Nitro output
is the currently verified build path.

## Evidence rules

- Source inspection is not database or deployment proof.
- A successful HTTP status is not a journey proof.
- A connector summary is evidence of that connector's observation, not a substitute
  for persistence, reload, negative-control, or provider evidence.
- No row is GREEN in this snapshot.
## S-G01 production order-boundary source checkpoint - 2026-09-15

- Source and pushed feature SHA: `dea5875c48100400879afc40b1cb0b83f8367712`.
- `origin/main`: `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`; unchanged.
- The order writer now gives membership-pricing refusal a stable code/reason, records `order_pricing_refused` at the real checkout boundary, and prevents an order insert when membership verification fails.
- Focused commerce regression: 4 files / 39 tests passed. TypeScript and `git diff --check` passed. Feature-only push and direct remote SHA verification passed.
- This is source evidence only. A deployed checkout refusal and persisted live audit row are not proven. No production SQL, Lovable publish, or main merge/push was performed.
- NOT PROVEN: live S-G01 checkout, owner-gated SQL/postchecks, deployed Store/admin journeys, deployed TestSprite, HitPay settlement, and FCM device delivery.
## Notification and join-boundary checkpoint - 2026-09-15

- Pushed feature tip: `086325baf7fa29d359a025b80f2ab38bd292292b`; `origin/main` remains `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`.
- `enqueueNotification` now records RPC errors/exceptions in `client_errors` with sanitized context.
- `joinSession` fails closed when existing participation cannot be verified and does not perform a service-role count/upsert fallback during schema drift.
- Evidence: notification packet 4 files / 11 tests; join packet 3 files / 21 tests; TypeScript PASS; `git diff --check` PASS.
- Source evidence only: the owner-gated current-gender/kicked join migration remains unapplied, and live join, notification, Store/admin, TestSprite, HitPay, and FCM delivery remain unproven.
## Refund/restock atomicity checkpoint - 2026-09-15

- Pushed feature tip: `634052e89bac820c7ab4cf83a75de23985b87045`; `origin/main` remains `9600f8976714cedbcbfd4d55c8aeabbd9fbff640`.
- Added `20260915110000_restock_order_items_atomic_latch.sql`: owner-applied, row-lock serialized, service-role-only restock RPC.
- The server rejects invalid restock RPC results and refund settlement now surfaces order read/status-write failures as reconciliation-required.
- Evidence: refund/restock packet 7 files / 76 tests; TypeScript PASS; `git diff --check` PASS.
- Source evidence only: migration application, live inventory concurrency, deployed refund/admin behavior, Store/admin, TestSprite, HitPay, and FCM delivery remain unproven.

## P1-E rating-history authorization checkpoint - 2026-09-15

- SOURCE_CODE_CHECKPOINT_SHA: 31bec02ca8fd9d7916ff6743b7bb56f96b118b62
- FEATURE_REMOTE_SHA_AT_SOURCE_CHECKPOINT: 31bec02ca8fd9d7916ff6743b7bb56f96b118b62 (direct git ls-remote verification)
- ORIGIN_MAIN: 9600f8976714cedbcbfd4d55c8aeabbd9fbff640; untouched.
- Source boundary: getPublicFlexRatingHistory is authenticated and server-side tier-gated to Pro/Elite before the service-role RPC. The requested profile ID is never used as the viewer identity.
- Negative controls: Free and Plus are refused before the admin RPC; unresolved membership is refused rather than normalized to an empty history. Visitor/Free teaser count remains bounded and public-projection-only.
- Evidence: flex-rating-history-access plus flex-rating-history-server-boundary, 14/14 tests; TypeScript PASS; git diff --check PASS.
- NOT PROVEN: deployed profile transition/refetch, live PostgREST role/RLS behavior, owner-gated SQL application, TestSprite deployment, Store/admin journeys, HitPay settlement, and FCM device delivery.
