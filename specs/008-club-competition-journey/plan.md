# Implementation Plan: 008 — Club & Competition User Journey

**Spec:** [spec.md](spec.md) · **Tasks:** [tasks.md](tasks.md) · **Created:** 2026-09-03
**Base:** `main` @ `04a54fef7` · **Deployed:** see §Technical Context — the deployed SHA is
currently **unreadable**, which is itself a finding.

---

## 1. Technical Context

| Item | Value |
|---|---|
| Stack | TanStack Start + React 19 SSR, TanStack Router flat-file routing, TanStack Query, Vite 7, Nitro/Cloudflare, Tailwind, vitest, zod |
| Data | Supabase Postgres; RLS is the security boundary; `SECURITY DEFINER` RPCs for privileged paths |
| Existing foundation | `leagues.club_id` (club as organiser) and **`league_teams.club_id`** (migration `20260903010000`, club as competitor) both already exist |
| Gates | `npx vitest run --project unit` · `./node_modules/.bin/tsc --noEmit --pretty false` · `npm run build` |
| Currency | MYR across every pricing surface |
| Deployed SHA | **NEEDS CLARIFICATION — unresolvable today.** `https://ilwirsports.app/version.json` returns `build: "unknown"`, `branch: "<no-branch>"`. The build-version emitter is not populating in the deployed build, so no agent can honestly name the production SHA. A nonsense-path control returns 404, so the endpoint itself is live. |

**Consequence of the unreadable SHA:** spec §9.2 of 007 requires every journey proof to name
the deployed SHA. Until the emitter is fixed, every "verified against production" claim in
this spec is unverifiable at the root. This is tracked as T016 below and blocks SC-004.

## 2. Constitution check

| Principle | Status | Note |
|---|---|---|
| GIT ≠ LIVE | **Respected** | Nothing here is claimed live; the owner publishes from Lovable |
| Never disable RLS, no broad `USING(true)` | **Respected** | Club entry is authorised in a server function and proven from the denied side |
| Membership is never an entry fee | **Respected** | Joining a club grants no competition entitlement; entry stays a separate paid act |
| `display_tier` is visual only, never gating | **Respected** | No tier gates any club or competition action in this spec |
| Nothing fabricated | **Respected** | FR-011's pillars are presented as ILWIR's standard, never as club-authored text |
| No QR means no competition points | Not touched | |

**No violations.** No complexity deviation to justify.

## 3. Method

The spec's central finding is that **the model is half-built**: club-as-organiser exists,
club-as-competitor does not. So the plan is deliberately *not* a redesign. It is (a) repair
the six verified defects, (b) add the one missing relationship the schema already anticipates,
(c) reorder the surface so participation leads.

Work is sequenced so that **nothing waits on the owner's one open decision** except the four
tasks that genuinely cannot be built without it.

## 4. Waves

| Wave | Contents | Depends on | Lane |
|---|---|---|---|
| **W0 — Repair** | T001-T006, the six verified defects | nothing | Agent 1 |
| **W1 — Reach** | T011-T012, club sessions listed publicly and members notified | nothing | Agent 2 |
| **W2 — Architecture** | T013-T014, participation above administration; tab purpose lines | W0 | Agent 1 |
| **W3 — Enter** | T007-T010, club as competitor | **owner decision** | Agent 2 |
| **W4 — Prove** | T015 first-time-member walk; T016 SHA emitter | W0-W2 | Agent 3 |

## 5. The open decision, and why only four tasks wait on it

**Question:** does a club enter a league as **one club team** (a single roster representing
the club) or as a **hub from which several teams enter**?

| | Model A — one club team | Model B — club as hub |
|---|---|---|
| Join UI | One button, one roster | Team picker, several rosters |
| `league_teams.club_id` | One row per club per season | Many rows per club per season |
| Roster rules | Club membership is the roster pool | Each team has its own roster |
| Fits today's data | Yes | Yes — the column does not constrain cardinality |

Both are buildable on the existing column. The answer changes T007's authorisation shape and
T008's affordance, which is why those four wait. **Everything else proceeds.**

## 6. Risks

| Risk | Mitigation |
|---|---|
| The deployed SHA is unreadable, so "verified live" cannot be honest | T016 fixes the emitter first; until then every proof states the SHA is unknown rather than guessing |
| Source-string tests get accepted as journey proof | Every task in this spec names a behavioural control; `readFileSync` + `toContain` does not satisfy it (007 FR-043) |
| An organiser action is mistaken for a participation action | FR-005 requires the two to be visually distinct, and T013 puts participation first |
| Club entry becomes an implicit entitlement | Constitution: membership is never an entry fee — entry stays separately authorised and paid |

## 7. Additional task arising from this plan

- **T016** Fix the production build-version emitter so `version.json` reports a real SHA and
  branch instead of `"unknown"` / `"<no-branch>"`. **Control:** a probe of the deployed
  `version.json` returns a 40-character SHA that matches a real commit, with a nonsense-path
  404 control alongside it. Until this passes, no task in any spec may state a deployed SHA
  as fact.
