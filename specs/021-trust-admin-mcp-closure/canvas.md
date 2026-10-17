# Product Implementation Canvas (FR-039), v2

Baseline: live `e9d1a328`, as of 2026-10-17. Each area has a PRD in `prds-v2/NN-*.md` and a PIP in `pips/NN-*.md`. Task IDs refer to `tasks.md` (v2). The v1 canvas is in `_superseded-2026-10-16/`.

| Area | Status | Owning spec(s) | Gap now | 021 tasks | Deferred follow-up | Owner gate |
|---|---|---|---|---|---|---|
| 01 Auth / Profile / i18n | partial | 001, 020, **021** | SSR locale leak (PHD5-003) | T002–T003, T007, T011–T012, T020–T021 | auth-profile-next | OD-8 |
| 02 Home / public discovery | partial | 020, **021** | Counters, hardcoded "KL", empty ad frame, h1 | T004, T013–T016, T018–T019 | public-seo-editorial | OD-1, OD-2 |
| 03 Sessions | shipped | 001, 004, **021** | Empty-radius dead end; host journey not yet proven live | T022–T025, T060 (verify) | sessions-host-ops | OD-6, OD-8 |
| 04 Clubs | shipped (flag OFF) | 002, 008 | Owner's #1 complaint; legacy rows | T061 (verify) | clubs-trust-operations | ORL B1/B2 |
| 05 Flex League | shipped | 003, 015, 018 | 0 confirmed results; two-phone test | T062 (verify) | flex-result-proof | OD-9 |
| 06 Team League / Tournaments | shipped | 003, 008 | Playoff trigger; paid registration rail | T063 (verify) | team-tournament-governance | OD-9 |
| 07 Store buyer | shipped (sandbox) | 006, 011, 013, 019 | QA products visible publicly | T018, T053 | commerce-runtime-proof | OD-2, HitPay LIVE |
| 08 Store staff + MCP | partial | 005, 017, **021** | Gaps G1–G10 | T008, T038–T047 | store-operations-connectors | OD-3 |
| 09 Membership & boosts | partial | 016, 019, **021** | Perk honesty; unknown status shown as Free | T048–T052, T054–T055 | membership-lifecycle-proof | OD-8 |
| 10 Admin | gap | 009, **021** | super_admin not treated as admin; capped KPIs; no user journey | T005, T009, T026–T037 | admin-operations-quality | OD-3, OD-4, OD-7 |
| 11 Chats / Notifications / Ask | partial | 002, 016 | Admin recipients; push never received on a device | T027 (+ regression) | messaging-connect | device/inbox |
| 12 Deen | partial | 004 | Analytics firing on worship; cross-user aggregate | T010, T016–T017 | deen-privacy-parity | OD-5 |
| Release hygiene / CI | partial | 017, **021** | `.env` scan; sanitizer marker; build stamp | T056–T059 | — | OD-10 |
| HitPay LIVE | blocked | 019 | NO-GO | — | — | owner |
| MCP 401 (D-057), /store perf (PHD5-004), /sw.js (D-058) | gap | future | — | — | separate specs | — |
