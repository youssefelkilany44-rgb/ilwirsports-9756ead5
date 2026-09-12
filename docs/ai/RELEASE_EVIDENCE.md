# ILWIR SPORTS - Release Evidence

Snapshot: 2026-09-12. Canonical main remains `b0228b4ccc8783850d535ca007089af59c9b10d4`;
the reviewed local candidate is `codex/wave0-convergence-0912` at source
checkpoint `ff1912015`. The latest full local unit gate is 6,655 passed, 172
skipped, zero failed, and zero unhandled across 759 files; this is source/test evidence,
not deployed or live-schema proof.

| Area | Code | Local test | Database/provider | Browser/deploy | Status | Blocker |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline and CI | current GitHub main observed; PR #1 diff reviewed read-only; candidate is ahead of main | direct TypeScript passed; direct Vite/Nitro build passed | not applicable | PR head has 16 failed runs; sampled Typecheck, Vite Build, and RLS jobs have zero steps | YELLOW | obtain an executable CI run before merging PR #1 |
| Store catalogue | public view reader, explicit projections, and defensive related-content rendering exist | focused Store/MCP/public-club gate: 32 passed | live admin probe resolves the view but receives permission denied; browser-role access unknown | historical telemetry reports schema-cache miss | RED | test anon/auth list and PDP against the deployed build |
| Store admin | role boundary and overview function exist; current source projects `paid_at`; Store staging/schedule/analytics/offers reads and rollback-preview live counts fail closed; `admin_store_overview` and filtered product feeds fail closed on read errors; product SEO draft and bundle cart writes propagate failures | Store hardening gate: 102 passed; projection gate: 14 passed; combined MCP read-failure contract: 7 passed; rollback-preview read gate: 24 passed; direct TypeScript and Vite/Nitro build passed before this focused fix | live orders projection evidence is historical and still lacks current candidate proof | `/admin/store` telemetry still reports the old deployed query; additional product/import diagnostic paths still need fail-closed audit | RED | publish/revalidate deployed SHA and current admin response |
| Importer | pipeline present; PR #1 reviewed and integrated on the feature branch (`b94810e01` + `1bfd04f5c`); Apify bulk path preserves missing titles and excludes them from draft creation | importer/MCP gate: 11 files, 80 passed; negative-control batch: 5 files, 44 passed; Apify truth gate: 4 files, 17 passed; full unit gate green | live marketplace extraction not proven | Lovable source remains on main; feature not published | YELLOW | owner/runtime proof for real marketplace extraction and draft persistence |
| HitPay purchase | sandbox path exists in source | historical proof is recorded, not rerun now | sandbox order evidence exists historically | current deploy SHA not independently matched | YELLOW | fresh deployed sandbox proof |
| HitPay live cutover | owner-only runbook exists | no live test | live keys and mode untouched | no live approval proof | BLOCKED_EXTERNAL | owner authorization and provider readiness |
| Refund | refund rail and tests exist | historical focused tests exist | live duplicate/refund inventory proof absent | not rerun | YELLOW | targeted runtime proof |
| Membership | billing path exists | not rerun in this wave | lifecycle proof absent | not rerun | YELLOW | sandbox membership journey |
| Flex League | existing models and functions exist | not rerun in this wave | player/match lifecycle not proven | not rerun | YELLOW | controlled lifecycle proof |
| Team League | existing wizard and fixture code exists | not rerun in this wave | teams and fixtures not proven | not rerun | YELLOW | controlled lifecycle proof |
| Tournament | existing engine and regression tests exist | not rerun in this wave | full progression not proven | not rerun | YELLOW | controlled lifecycle proof |
| MCP | manifest and tools now use the admin-only fixed-shape metadata RPC; public catalogue consumers use explicit views; Store admin and customer reads reject partial data | boundary, manager, overview, catalogue, and hardening contracts passed in the current Store gates; combined read-failure contract is 7/7; rollback-preview read gate is 24/24 | owner must apply and verify the admin RPC/view grants | historical live connector returned `Invalid schema: information_schema`; current deployed behavior not revalidated; read-only audit found more product/import diagnostic fallbacks | RED | owner applies migrations, reloads PostgREST, then runs direct anon/auth/service-role probes |
| FCM | signed-action and registration code exists | no device run | device delivery not proven | no physical-device proof | BLOCKED_EXTERNAL | device/background evidence |
| Email | templates and server paths exist | not rerun | inbox delivery not proven | no inbox delivery proof | YELLOW | provider and inbox evidence |
| AdSense | source checks exist | not rerun | account approval external | no account Ready proof | BLOCKED_EXTERNAL | publisher approval/CMP evidence |
| UX and seven tabs | route/component inventory exists; admin shell now excludes customer Playbook overlay; profile hydration read is deferred; Articles list status transition is server-owned | unit project: 6,655 passed, 172 skipped, 0 failed, 0 unhandled across 759 files; focused regression gate: 143 passed, 1 skipped; admin shell/root gate: 10 passed; profile hydration gate: 7 passed; Apify truth gate: 17 passed; Articles transition gate: 3 passed | not applicable | Chromium Storybook project exits with ICU descriptor error; deployed Store observation showed the pre-fix overlay defect, profile React 418, and Articles publish failure; candidate is not deployed | YELLOW | publish a candidate and perform independent multi-width admin/customer QA |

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
