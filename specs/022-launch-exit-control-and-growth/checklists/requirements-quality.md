# Requirement-quality checklist: spec 022 (security, money, i18n, a11y, 375 px, SSR)

- [x] CHK001 Every FR cites a source ID (PD/HP/MC/LG/AD/LED).
- [x] CHK002 Money: refund ceiling enforced in the DB with a row lock (FR-012, T016); one pricing authority kept (T010).
- [x] CHK003 Money: the HitPay flip is owner-executed; the agent only verifies (FR-017, Constitution VI).
- [x] CHK004 AuthZ is server-side for every new MCP tool and staff action (FR-020..037, T044).
- [x] CHK005 Privacy: no worship data on any admin/MCP surface; contacts masked except the audited directory (FR-036).
- [x] CHK006 Audit: every write tool needs a reason, a confirm token and an audit row; raw args are never stored (T050).
- [x] CHK007 Migrations: forward-only, timestamps assigned per lane, lock_timeout 8 s, no TRUNCATE (plan §Data).
- [x] CHK008 i18n: conduct text in 7 locales (T032); prices stay LTR in RTL (Phase D).
- [x] CHK009 a11y: axe 0 serious/critical; 44 px targets; named markers (T082).
- [x] CHK010 375 px is a first-class target in every Phase D lane (T131).
- [x] CHK011 SSR: no `.server` import in client code; city pages read data server-side (T103).
- [x] CHK012 Content: humanizer + no-ai-slop + readiness ≥ 60 + sources; one per slot (FR-056).
- [x] CHK013 Owner decisions are listed explicitly; no agent picks a product rule (spec §Clarifications).
- [x] CHK014 Lanes own disjoint files; shared files have a single owner (plan §Lanes).
- [x] CHK015 Every lane ends with a self-audit task.
