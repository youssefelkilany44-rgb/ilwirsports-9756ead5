# Product Implementation Canvas (FR-039)

Baseline live build `e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe` · 2026-10-16

| Area | Status | Owning spec(s) | Gap now | Next action | Owner gate |
|---|---|---|---|---|---|
| Auth / Profile / i18n | partial | 001, 020, **021** | SSR locale leak (PHD5-003) | 021 T010–T013 | — |
| Home / Play public trust | partial | 020, **021** | counters, KL hardcode, ads frame, h1 | 021 T014–T021 | — |
| Sessions | shipped | 001, 004, **021** | empty-radius dead end | 021 T019 | — |
| Clubs | shipped | 002, 008 | club featured perk unbuilt | Coming soon (021 T046) | — |
| Flex League | shipped | 003, 015, 018 | auto-forfeit policy | future spec | owner decision |
| Team League | shipped | 003, 008 | paid registration rail | after HitPay LIVE | owner |
| Store (buyer) | shipped (sandbox pay) | 006, 011, 013, 019 | QA products public; LIVE pay | 021 T018; LIVE separate | owner (LIVE) |
| Store (staff MCP) | partial | 005, 017, **021** | G1–G10 | 021 T030–T043 | — |
| Membership | partial | 016, 019, **021** | unbuilt perks shown, plan IDs NULL | 021 T046–T047 | owner (plan IDs) |
| Admin authority | gap | 009, **021** | super_admin ≠ admin in SQL + local guards | 021 T022–T025 | owner applies migration |
| Admin lists/KPIs | gap | 009, **021** | capped samples, blank KPIs | 021 T026–T027 | — |
| Admin user journey | gap | **021** | no merged view | 021 T028–T029 | — |
| Release hygiene / CI | partial | 017, **021** | `.env` secret scan, sanitizer marker in CI | 021 T048–T050 | — |
| Payments (HitPay LIVE) | blocked | 019 | NO-GO | not in 021 | owner |
| MCP auth 401 (D-057) | gap | future | 401 on some clients | separate spec | — |
| `/store` perf (PHD5-004) | gap | future | latency | perf spec | — |
| `/sw.js` (D-058) | gap | future | SW health | separate | — |

Task IDs reference `tasks.md` of this spec.
