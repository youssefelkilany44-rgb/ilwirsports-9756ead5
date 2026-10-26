# Plan: 007 — Launch Readiness Programme

**Spec:** [spec.md](spec.md) · **Research:** [research.md](research.md)
**Base:** `main` @ `c04e9167e` · **Deployed production:** `4733fd9e8`
**Stack:** TanStack Start + React 19 SSR · Supabase Postgres with RLS · Vite 7 · vitest · Capacitor shell · TestSprite CLI

This plan says *how* spec 007's 38 requirements get satisfied. It adds no requirements.
Spec §1.2 already establishes what is built; this plan never re-derives that.

---

## 1. Technical context

| Dimension | Value |
|---|---|
| Surfaces in scope | 116 admin route files · 7 main user tabs · sessions, arena, deen, profile |
| Existing assets to extend, never rebuild | `admin-operations-registry.ts` (3,647 lines, has its own coverage scanner) · `arena-engine.tsx` · `use-arena-announcer.ts` · `xp-logger.server.ts` · `ThemeSettings.tsx` · `contrast-wcag-aa.test.ts` · `all-routes-mounted.test.ts` |
| Locales | 7, including Arabic RTL |
| Gates | `npx vitest run --project unit` · `./node_modules/.bin/tsc --noEmit --pretty false` · `npm run build` |
| Deploy | Owner-only, via Lovable Publish. No agent or coordinator path exists. |
| Unknowns | None blocking. All three spec clarifications resolved 2026-09-03; R1's count deliberately deferred to FR-001's own output. |

## 2. Constitution check

Evaluated against `specs/constitution.md`. No violation requiring justification.

| Principle | How this plan complies |
|---|---|
| 1. GIT ≠ LIVE | §6 gates every runtime requirement on owner publish. Every task row carries `in-main` vs `live`. No status word implies deployment. |
| 2. Small store, not enterprise | R2: no speculative guide batches. FR-001 reconciles, then targeted guides only. FR-037 scoped to core journeys, not all 116 admin routes. |
| 4. RLS intact | FR-033's sweep authored as SQL for the owner; no agent runs it against production. Authorization proven from the denied side. |
| 5. No fabrication | Directly implemented by FR-005 (no unverified Atlas pin), FR-019 (no invented mosque pin), FR-023 (no XP source that does not exist), FR-027 (no placeholder ad unit), SC-008. |
| 6. Mobile-first + a11y | R6 converts the quality bar into measured DOM assertions at 375px against WCAG 2.1 AA. Extends the existing contrast gate. |
| 8. Worship free + private | FR-021 and SC-007 forbid tier-gating any worship feature. Deen/Barakah stays private and unranked. |
| 9. Secrets | FR-033 verifies presence only. No secret value in any output, ever. |
| 10. Evidence before claim | §4's method: source read → runtime probe → negative control → only then a status word. |

**Post-design re-evaluation:** unchanged. The design in §5 introduces no new surface that
touches payments, secrets or RLS, and the one database-touching requirement (FR-033) is
explicitly owner-executed.

## 3. Non-negotiable constraints carried from spec §2.3

`progress.txt` §N locked decisions are constraints on every task and are never work
items: the five pillars and ILWIR's meaning; obsidian/gold/emerald; `display_tier` is
visual only and never gating logic; do not rewrite the XP engine and Deen XP stays
private; HitPay-only for platform leagues; membership is never an entry fee; worship is
never paywalled; never show "Kotam"; no QR means no competition points; never disable RLS
and never `USING(true)`.

## 4. Method

The ordering is fixed per requirement and is not negotiable:

```
  read the code  ->  probe the runtime  ->  run a negative control  ->  only then assign a status
```

A control is mandatory. Across this programme, six investigations produced a wrong
negative that a control caught within a minute — a "missing" remote branch that existed,
six "unregistered" MCP tools that were shared helpers, a sitemap "serving text/html" that
was an artefact of `curl -I`, a "404ing" bundle, a placeholder ad slot that is a guarded
sentinel, and four apparent feature absences that were naming mismatches. **A grep count
is a hypothesis; the file behind it is the evidence.**

Status vocabulary, unchanged from spec 006 §3 so the two ledgers stay comparable:
`proven` · `partial` · `broken` · `owner-gated` · `unverified`. Default is `unverified`.

Every row that touches a user-visible surface additionally carries **`in-main`** or
**`live`**, per constitution principle 1.

### 4.1 Method per class of requirement

| Class | Requirements | How it is proven |
|---|---|---|
| Inventory / reconciliation | FR-001 | Generated artefact checked into the repo, produced by the registry's own scanner, with a control asserting a minimum entry count so it cannot pass vacuously |
| Resolver correctness | FR-002, FR-003 | Probe the URL, assert the resolved entry id. Negative control: a URL that must *not* resolve to that entry |
| URL state | FR-004 | Set each filter, copy the URL, open it in a clean context, assert the same view. Reload and back must both survive |
| Data honesty | FR-005, FR-008, FR-009, FR-019, FR-023, FR-025, FR-027 | Read the source value, assert the rendered value, and assert the *absence* of a value where the source is unknown |
| Session behaviour | FR-010 – FR-016 | Act as host and as participant; read the row before and after; reload and read again. Three reads, not one |
| Authorization | FR-007, FR-033 | Proven from the **denied** side. A staff-side success proves nothing about a customer's access |
| Rate limiting | FR-032 | Drive the endpoint past the threshold, assert shedding, then assert a genuine user still authenticates |
| Coverage sweeps | FR-026, FR-035, FR-036, FR-038 | DOM measurement per R6, every route × every state. Deliberately break each state rather than waiting to encounter it |
| External outcomes | FR-030, FR-031, AdSense/indexing | Tracked as waiting conditions. Never marked `proven` by an agent |

## 5. Design artefacts

- [data-model.md](data-model.md) — the five entities spec §6 names, with their fields, states and validation rules.
- [contracts/admin-registry-entry.md](contracts/admin-registry-entry.md) — what makes a registry entry and its guide complete; the contract FR-001 and FR-006 are measured against.
- [contracts/session-participant.md](contracts/session-participant.md) — host versus participant, attendance and payment chip states; the contract FR-010 – FR-013 are measured against.
- [quickstart.md](quickstart.md) — runnable validation scenarios proving the programme's claims.

## 6. Sequencing

| Wave | Contents | Gate to the next wave |
|---|---|---|
| **W0** | FR-001 registry reconciliation · FR-032 auth rate limit · FR-034 analytics reconciliation | The true guide backlog is published; the one unguarded logging endpoint is closed |
| **W1** | FR-002, FR-003, FR-004, FR-005 (admin correctness) · FR-010, FR-011, FR-012, FR-013 (host and participant truth) | Admin resolves correctly and a host can run a session without an unexplained state |
| **W2** | FR-006 targeted guides *from FR-001's output only* · FR-007 §C1 re-verification · FR-008, FR-009 · FR-014, FR-015, FR-016 | Every admin surface FR-001 named has a real guide; sessions depth complete |
| **W3** | Arena and deen: FR-017, FR-018, FR-019, FR-020, FR-021, FR-022 · Identity truth: FR-023, FR-024, FR-025, FR-026 · Growth: FR-027, FR-028, FR-029 | No fabricated data reaches a user on any surface |
| **W4** | FR-035 seven-tab sweep · FR-036 i18n/RTL · FR-037 light mode on core journeys · FR-038 visual and a11y pass | **Owner has published.** These are runtime requirements and cannot be closed against a build that is not deployed |
| **W5** | FR-033 SECURITY DEFINER sweep (owner-executed) · FR-030, FR-031 native · §J1 AI Companion server backing | — |
| **W6** | FR-039 CUJ naming and mapping · FR-040 one transaction per journey · FR-041 axe-core accessibility gate · FR-042 synthetic monitoring after publish · FR-043 no unit or source-read proof for journey rows (Phase 11, T071–T088) | **Owner has published and the sandbox runbook is run.** CUJ rows are proven only against the deployed SHA recorded with each result |

Wave rows enumerate every requirement id rather than using range notation, so a
coverage check can verify the schedule mechanically. All 43 are scheduled exactly once.

**W0 is not parallel.** FR-001 gates every guide task in W2, and scheduling guide work
before it exists is exactly the ~100-document filler the constitution forbids.

**W4 is hard-blocked on deploy.** Production serves `4733fd9e8`. Any sweep run today
measures a build that does not contain this programme's work. Per R7, no W4 row may carry
a `live` status before the owner publishes.

## 7. Lane assignment

Per R8, and consistent with the existing 001–006 lanes so no file has two owners:

| Lane | Owns in 007 | Must not touch |
|---|---|---|
| **Agent 1 (customer)** | FR-010 – FR-016 sessions surface · FR-017, FR-019 – FR-022 arena and deen UI · FR-024, FR-026 identity surfaces · FR-035 – FR-038 sweeps | `admin.*`, `lib/mcp/**`, `supabase/migrations/**`, `admin.functions.ts` |
| **Agent 2 (admin/server)** | FR-001 – FR-009 admin operating system · FR-023, FR-025 XP and MVP server truth · FR-027 – FR-029 growth surfaces · FR-032, FR-034 | customer routes, `components/store/**`, `components/clubs/**` |
| **Coordinator only** | FR-033 (owner-executed SQL) · any count discrepancy · any decision about what "done" means · all merges | — |

Shared files (`admin-operations-registry.ts` is Agent 2's; `arena-engine.tsx` is Agent
1's) are declared here so a conflict is raised rather than silently resolved.

Worktrees off `main`, never on it:

```
git worktree add ../ilwir-007-customer -b feat/007-customer
git worktree add ../ilwir-007-admin    -b feat/007-admin
```

No `git add -A`. No push to `main`. The coordinator merges after inspecting the full
diff and re-running the gates in its own checkout.

## 8. Risks

| Risk | Mitigation |
|---|---|
| ~100 guides written for surfaces that already have one | FR-001 gates every guide task; W0 is serial |
| An agent marks a runtime requirement `proven` against an undeployed build | Every user-visible row carries `in-main` vs `live`; W4 is gated on publish |
| A grep count is mistaken for a finding | §4's control rule; six wrong negatives already caught this way |
| A requirement is duplicated from 001–006 | Spec §2.2 names the owning spec for every excluded area; one owner per row |
| Light mode expands into a 116-route programme | FR-037 is scoped to core journeys by owner decision; admin deep surfaces explicitly excluded |
| AI calling re-enters scope through §D5 | FR-016 stops escalation at messaging by owner decision |
| A stale count in the constitution is used as a gate | Gates are command exit codes, never remembered numbers |

## 9. Out of scope for this plan

Everything spec §2.2 assigns to 001–006; live HitPay; the marketing content engine
(§K4, §K6) beyond where it touches a product surface; external review outcomes (AdSense
approval, Google indexing, app store review), which are tracked as waiting conditions and
can never be marked `proven` by an agent.
