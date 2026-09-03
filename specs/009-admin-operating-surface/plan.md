# Implementation Plan: 009 — The Admin Operating Surface

**Spec:** [spec.md](spec.md) · **Tasks:** [tasks.md](tasks.md) · **Created:** 2026-09-03

## 1. Technical context

| Item | Value |
|---|---|
| Scope | 91 admin route files (116 total minus 25 `admin.store.*` owned by spec 006) |
| Stack | TanStack Start + React 19 SSR, TanStack Router, Supabase Postgres with RLS |
| Auth | 6-role RBAC enum, already complete — not rebuilt here |
| Gates | `npx vitest run --project unit` · `tsc --noEmit --pretty false` · `npm run build` |
| Deployed SHA | **Unreadable.** `/version.json` returns `build: "unknown"`. Records say `SHA: UNKNOWN` until spec 008 T016 lands |
| Largest files | `admin.sponsors` 2,121 · `admin.ai-calls` 1,797 · `admin.analytics` 1,621 · `admin.users` 1,244 |

## 2. Constitution check

| Principle | Status |
|---|---|
| Every admin mutation needs server-side auth | **Enforced** — FR-007, T017 |
| Never disable RLS, no broad `USING(true)` | **Respected** — no policy is relaxed; T016 proves refusal |
| Nothing fabricated | **Central to the spec** — FR-003, and class D exists precisely to name it |
| No secret or row-level personal data in logs or evidence | **Enforced** — FR-009 binds every evidence file |
| HitPay sandbox only | **Enforced** — T005 forbids triggering a real payout or refund |

**No violations.** No complexity deviation to justify.

## 3. Method — why classify before fixing

"Feels like dead tabs" is one symptom with four causes (spec §2), and the remedies are
mutually exclusive: an honest empty state (A) needs *nothing*; a broken read (B) needs a query
fix; a dead control (C) needs the control to act or be deleted; a demo (D) needs a **label**,
not a repair. Fixing before classifying risks "repairing" a tab that was correct — which is
how `admin.security-findings` nearly got deleted despite being intentional, and how the admin
globe was nearly written off as dead code when the real defect was an exact-string city
lookup.

So Phase 1 is the deliverable. It converts one vague complaint into 91 decided rows.

## 4. Waves

| Wave | Contents | Depends on | Lane |
|---|---|---|---|
| **W0 — Classify** | T001-T010, nine parallel passes then consolidate | nothing | Agent 3 (verification lane) |
| **W1 — Truth** | T011-T013, label demos, kill fabrication, fix broken reads | W0 | Agent 2 |
| **W2 — Controls** | T014-T015 | W0 | Agent 2 |
| **W3 — Access** | T016-T017, denied-side proof | W0 | Agent 2 |
| **W4 — Presentation** | T018-T021 | W1 | Agent 1 |
| **W5 — Gate** | T022 | all | Agent 3 |

W1 and W4 are deliberately ordered: **never restyle a tab whose data is wrong.** A beautiful
tab showing fabricated numbers is worse than an ugly one showing the truth.

## 5. Risks

| Risk | Mitigation |
|---|---|
| An agent classifies all 91 as "A — working" without opening them | T001's control forbids an undefended all-A result; T022's gate must be seen failing |
| Source reading substitutes for opening the tab | Spec 007 FR-043 applies; every row names a runtime observation |
| A correct-by-design surface gets "fixed" | §1.2 lists what must not be re-litigated; class D is a label, never a deletion |
| Personal data leaks into evidence files | FR-009 binds every inventory and evidence file; records carry route and class, never rows |
| 91 tabs exhausts an agent mid-way | Nine independent domain files, each committable alone; a half-finished wave still leaves usable ground |
| Real money moves during the money pass | T005 is sandbox-only and forbids triggering payouts or refunds |

## 6. What this plan does not do

It does not rebuild RBAC, does not touch the Store admin (spec 006), does not build the
registry or guides (spec 007), and does not delete `admin.security-findings`.
