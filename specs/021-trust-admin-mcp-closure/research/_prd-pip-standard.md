# PRD + PIP writing standard — ILWIR SPORTS knowledge base (v2, 2026-10-17)

Each product area gets **two files**:
- `prds-v2/NN-<area>.md`: the PRD (the owner calls it a "BRD": business + product requirements).
- `pips/NN-<area>.md`: the Project Implementation Plan, which turns that PRD into ordered build phases.

They replace the first drafts in `_superseded-2026-10-16/prds/`. Reuse only facts you re-verify.

## Evidence rules (non-negotiable)
- **Repo facts** need `path:line` under `D:/app/ilwirsports2/_codex_work/phase-c-0929/`. Open the file to confirm. Before writing "absent", grep two naming variants (negative control).
- **External best practice** needs a citation `[n]` with a URL. Use `research/R2-competitive-consumer.md` and `research/R3-commerce-admin-mcp.md` first. Search the web yourself only for gaps.
- **Owner voice and status** need a ledger ID. Allowed IDs:
  - `ORL A1..K2` from `OWNER_REQUEST_LEDGER.md`
  - `REQ-*` from `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md`
  - `OL Lnnn` from `specs/020-release-journey-closure/open-ledger.json`
  - `PHD5-00n` and `F-0nn` / `D-0nn` from Phase D reports

  `research/R1-user-evidence.md` already maps these per area. Use its contradiction register (C1–C18) and repeat-request list (R1–R13).
- Never invent users, numbers, prices, reviews, stock, analytics, venues or mosque claims.
  - Live membership prices are **RM12 / RM29 / RM59 per month** (RM120 / 290 / 590 per year). Source: `supabase/migrations/20260614203132_2cc0e298-6440-48a4-9827-031b51d2f2b3.sql:92-94`, plus the live DB/page per R1 C1.
  - The RM19.90 / 49.90 / 99.90 figures in older ledgers are **stale**. Record this as contradiction C1 for an owner decision. Never present it as current.
  - HitPay plan IDs are **optional** in code: `src/lib/membership-billing.functions.ts:9-12` creates ad-hoc recurring billing when they are NULL. The PRD must state this and leave the "fail closed?" question open to the owner (C2).
- Mark anything unproven `UNVERIFIED —`. A source-test DONE is not live proof (Constitution I, IV).

## PRD template (use these headings exactly)

```
# PRD NN — <Area>    (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: <shipped/partial/gap> · Owning specs: <001…021> · Owner gates: <list>
Live baseline: e9d1a328 · Supersedes: _superseded-2026-10-16/prds/<file> (if any)

## 0. TL;DR (5 lines max)
## 1. Business context (BRD)
   1.1 Problem statement (whose problem, how big, evidence)
   1.2 Business objectives (3, orthogonal, measurable)
   1.3 Why now / what it unlocks / cost of not doing
   1.4 Constraints (constitution principles that bind this area, by roman numeral)
## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
## 4. Competitive & best-practice benchmark (matrix ✅/⚠️/❌ vs 4–7 products + patterns to copy + anti-patterns) [cite]
## 5. Scope
   5.1 In scope (v1 = spec 021 slice) · 5.2 Next (v2, future spec) · 5.3 Non-goals · 5.4 Parking lot
## 6. Key features (feature list with one-paragraph behaviour each)
## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
## 8. Screen-by-screen UX spec
   For EVERY screen/route in this area (give route file path):
   - Purpose · Entry points · Primary action (one) · Secondary actions
   - Layout at 375px (top→bottom blocks) and ≥1024px differences
   - Components (existing component paths where known)
   - States: loading (skeleton, no "no records" flash) / empty (status + next action) / error (plain words + retry) /
     restricted (auth-lapse or role) / success / offline
   - Copy (key strings, tone: disciplined, premium, respectful; no fake urgency) · i18n + RTL notes (7 locales)
   - Accessibility (targets ≥44px, labels = visible text, focus order, reduced motion, contrast AA in light + dark)
   - Trust cues (what reassures the user on this screen)
## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty
   (Constitution VII; knees covered), one primary CTA per view, light-mode contrast, no pop-ups in money flows)
## 10. Functional requirements
   | ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance p75 targets, SSR determinism,
    i18n/RTL, a11y WCAG 2.2 AA, observability, idempotency for money)
## 12. Data & technical design (tables/columns from types.ts, RPCs, server fns, MCP tools, events; what changes)
## 13. Edge cases & alternative scenarios (≥10 per area; think one step ahead: concurrency, refunds, timezones/prayer
    times, deleted users, role changes mid-session, slow network, duplicate taps, locale switch, guest→signed-in)
## 14. Dependencies (other areas/PRDs, owner gates, external providers)
## 15. Metrics (North Star, inputs, guardrails; each with source table/event "exists file:line" or "missing")
## 16. Risks (likelihood × impact, mitigation)
## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
## 19. Sources
```

## PIP template

```
# PIP NN — <Area>
Pairs with prds-v2/NN-<area>.md · Version 2.0 · 2026-10-17

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
## 2. Phases (ordered; each phase):
   ### Phase P<n> — <name>
   - Goal · FRs covered · Release (021 or future spec number)
   - Work items: | # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + `npx vitest run <file>`) | Skill / expert / plugin |
   - Data/migration notes (forward-only, idempotent, lock_timeout ≤8s, owner applies)
   - Exit criteria (observable, measurable) · Rollback
   - Risks inside this phase
## 3. Dependency graph (which phases/areas block which; mermaid allowed)
## 4. Verification plan (unit → contract → live Phase D lane; which QA account: QA_ADMIN/QA_ADMIN2/QA_PLUS/QA_FREE/QA_FREE2/QA_FREE3; Pro = BLOCKED)
## 5. Owner gates & decisions needed before each phase
## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
```

### Skill names you may cite (verified installed; do NOT cite any other)
react-patterns, react-testing, security-review, postgres-patterns, database-migrations, e2e-testing, webapp-testing,
accessibility, better-accessibility, better-ui, better-layout, better-writing, apple-design, agent-mcp-builder,
mcp-server-patterns, api-design, browser-qa, canary-watch, wb-expert-engineering-practice-expert,
wb-expert-code-review-expert, testing-accessibility-auditor, seo, deployment-patterns, frontend-patterns,
coding-standards, tdd-workflow, verification-loop, search-first, engineering-senior-developer, testing-api-tester,
engineering-database-optimizer, engineering-i18n-engineer, engineering-frontend-developer,
engineering-backend-architect, engineering-devops-automator, design-ui-designer, design-ux-architect,
design-ux-researcher, dashboard-builder, marketing-conversion-ops, github-workflow-automation, github-code-review,
security-secrets-credential-engineer, security-appsec-engineer, wb-expert-security-engineer,
wb-expert-database-schema-design-sql-query-tuning-expert, testing-evidence-collector, testing-reality-checker.
NOT installed (never cite): i18n-localization, tanstack-start, supabase, github-actions, engineering-security-engineer, page-cro, form-cro.

### Build rules to embed in PIPs
- Run `node_modules/.bin/tsc --noEmit`, never `npm run typecheck`/`build`. Their lifecycle hooks rewrite `public/version.json`.
- Tests run serially, one file at a time. Never run `vite build` locally.
- Stage explicit paths only. Never stage `src/routeTree.gen.ts` or `public/version.json`.
- Migrations are forward-only. The owner applies them, and Publish is owner-only.

## The 021 release slice (what "Release 021" may contain)
Mark an FR **021** only if it is one of the following:
- P0 trust/safety/correctness fixes already identified: PHD5-003 per-request locale; honest counters; no hardcoded city; ads collapse; QA products hidden; sessions empty-radius recovery; h1; super_admin ⊇ admin; canonical admin helper; admin recipients; exact counts + paging; KPI states; merged user journey; MCP G1–G10; membership "Coming soon" + honest paid-tier state; CI `.env` scan + A-B-A/sanitizer CI; version stamp branch.
- P0 items your evidence proves are broken live and are small and contained.

Everything else is **next** (name the likely future spec, e.g. `022-sessions-host-ops`), with a one-line reason.
