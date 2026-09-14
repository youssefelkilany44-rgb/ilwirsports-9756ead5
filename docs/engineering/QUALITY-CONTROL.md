# ILWIR SPORTS — Engineering Quality Control

**Audience:** every human and every agent working in this repository.
**Status:** owner-stated practice, 2026-09-14.
**Companion:** `scripts/quality-gate.mjs` (the executable half of this document).

---

## 1. The actual diagnosis

This project does not have a knowledge problem. It has an **enforcement problem**.

Measured on `df24a78c0` (2026-09-14):

| Asset | Count |
|---|---|
| GitHub Actions workflows | 51 |
| Workflow runs, all time | 6,148 |
| Runs where a job actually executed | **0** |
| Unit test files | 777 |
| Playwright specs | 119 |
| Audit scripts (`scripts/audit-*`, `verify-*`) | 18 |
| `pre-push` hook installed | **no** |
| `npm run lint` (`eslint .`) on a clean `df24a78c0` | **RED** |

Every workflow run returns `conclusion: failure` with `runner_id: 0`, `runner_name: ""`,
`steps: 0`, in about two seconds. No runner ever picks up a job. `package.json`
declares a `prepush` script; `install:git-hooks` exists; the hook was never installed.

Two further facts, both verified on a clean checkout:

- **`npm run lint` already fails at base.** `audit-tmp.mjs` — a 61-line one-off Playwright
  scratch script with a hardcoded Linux `/bin/chromium` path — was committed to the repo
  root, and `e2e/_helpers/auth-redirect-log.ts:21` uses `(window as any)`. Neither is
  anyone's current work; both have been sitting in the tree. A gate that is red on a clean
  checkout teaches everyone to ignore it.
- **`eslint .` is not merely slow here, it is unreliable.** A full-repo run died with a
  native V8 stack (`BaseThreadInitThunk`) under memory pressure. `quality-gate.mjs`
  therefore lints the **diff** by default and only sweeps the whole repo under
  `--lint-all`. Linting the diff is the signal; linting the world is noise.

**Consequence:** every standard this repo has written is currently decorative. That is
the root cause behind almost every quality failure listed in §2. Fixing the runner quota
is the single highest-value action available, and it is an owner/account action, not a
code change. Until it is fixed, `scripts/quality-gate.mjs` must be run by hand and its
output pasted into the handoff.

---

## 2. Rules, each earned by a real failure

### R1 — Evidence or it did not happen

A claim without a command and its output is not a finding. Write the command, paste the
number. "Tests pass" is not evidence; `16 passed (16)` with the file list is.

> **Earned by:** `20260904030600_team_identity_and_registrations.sql`. The migration was
> written, marked `[x]`, and never applied. Because nothing executed it, nobody noticed it
> grants **SELECT only** — no INSERT/UPDATE/DELETE policy — so every table it creates is
> permanently unwritable. Three separate sessions then treated the tables' absence as a
> production incident. It is not: `src/` has zero references to either table.

### R2 — Negative control before every reported absence

A zero-hit grep is usually a naming mismatch, not a missing feature. Before writing "X is
missing", search for the concept under at least three names and check the generated types.

> **Earned by:** the `public.teams` false alarm. `grep -rn 'from("teams")' src/` returned
> nothing, which looked like a broken Team League. The real product runs on `league_teams`
> (96 references, 20 files). The one near-match was a React Query key string,
> `"league-public-teams"` — not a table.

### R3 — `DONE_AND_PROVEN` ≠ `DONE_SOURCE_ONLY` ≠ `EXTERNAL`

Never let these collapse. A checkbox ticked in `specs/*/tasks.md` proves someone typed
`[x]`. It does not prove the code works, and it does not prove it shipped.

- **DONE_AND_PROVEN** — a command produced evidence, in this session.
- **DONE_SOURCE_ONLY** — the code reads correct; not executed against production.
- **EXTERNAL_PROOF_REQUIRED** — blocked on credentials, a device, a provider, or a human.
- **OWNER_GATED** — a human decision is the blocker, not code.

Marking something EXTERNAL when it is merely unfinished is the most common lie in this
repo. Unfinished code is `PARTIAL`.

### R4 — Migrations are forward-only and must be writable, or they are not done

A migration that enables RLS and adds only a `SELECT` policy is a bug, not a conservative
choice: it ships a table nobody can write to. Every new table needs, at minimum, the write
policies for the roles that legitimately write, and a GRANT matching them.

Before applying any migration, answer all six: **what creates it, what reads it, what
writes it, who is authorised, what happens on replay, and how do I roll it back.**

> **Earned by:** `restock_order_items` — `SECURITY DEFINER`, granted to `authenticated`,
> with no ownership check and no role check in the body, so any signed-in member could
> inflate sellable stock for any order. `reserve_order_stock` in the same codebase *does*
> check ownership. The inconsistency between two sibling functions was the tell.

### R5 — The client never decides money or truth

Prices, discounts, XP, attendance validity and standings are derived server-side and
verified again on the way back. A webhook replay must not double-register, double-activate,
double-charge or duplicate a receipt.

> **Earned by:** the HitPay path, which does this correctly —
> `recordHitpayWebhookEvent()` dedupes *before* any downstream write and short-circuits
> `duplicate → 200`, plus a monotonic ledger that refuses to downgrade a `succeeded`
> payment. This is the standard the rest of the codebase should be held to.

### R6 — Attendance provenance must be structural, never implied

Project law (AGENTS.md): *"Attendance and session validation use real QR-backed records; a
host alone never validates a session."*

The safe pattern is that verified and host-attested attendance are **distinguishable from
the row itself**, not from a comment or a UI convention. The canonical example in this repo:

```
status = 'attended' AND attended_at IS NOT NULL   → QR-verified (scan or self check-in)
status = 'attended' AND attended_at IS NULL       → host-attested (override / reconcile)
```

Read that through one shared predicate (`src/lib/sessions/attendance-verification.ts`), never
re-derive it inline. An emergency override must never be able to masquerade as verified
attendance in XP or reward logic.

### R7 — Every realtime subscription proves its own cleanup

One channel per logical domain, a deterministic topic, ref-counted acquire/release, and an
explicit unsubscribe on unmount and on route change. Test it: N mounts must produce 1
channel, and an unmount must produce 0.

> **Earned by:** the notification storm. Five independent subscribers each created their
> own channel with a **random topic suffix per mount**; one socket drop closed all of them,
> each retried on its own timer, each remount re-subscribed — an amplifying loop that also
> drowned telemetry. Fixed by a single per-user hub with a deterministic topic.

### R8 — Write the report, even when the work is done

Work that is not reported does not exist to the next session. A lane that finishes its
changes and skips the handoff has produced the same result as a lane that did nothing.

> **Earned by:** three lanes in this repo made real, good changes and returned no report.
> The changes were only found by diffing their worktrees afterwards.

### R9 — New exported logic ships with a test, or it is not finished

A new exported function is a new contract. If it has no test, the next person cannot tell
whether a later change broke it, and neither can the author.

> **Earned by:** a lane in this repo added `seededRoundOneSlots()` and `nextSeed()` — real
> fixes, including a genuine seed-reuse bug where counting teams instead of taking
> `max(seed)+1` would hand two teams the same number after a withdrawal — and changed 318
> lines of `tournaments.functions.ts` with **no test covering any of it**. The work is
> good. It is not finished. The pre-existing `src/test/laneb-tournament-bracket.test.ts`
> covers the *old* exports and does not mention the new ones — which is exactly the
> negative control from R2: a test file with the right name is not coverage.

---

## 3. The handoff contract

Every unit of work — human or agent — ends with this block. No exceptions, no prose
substitutes.

```
SCOPE:
FILES READ:
FILES MODIFIED:
ROOT CAUSE:
IMPLEMENTATION:
TESTS:          exact commands + real pass/fail counts
RISKS:
UNVERIFIED:     anything not proven, explicitly
NOT DONE:       mandatory — an empty section is a claim too
```

`NOT DONE:` is not an admission of failure. It is the section that stops the next session
from re-discovering your dead ends. Leaving it blank is the failure.

---

## 4. The gate

```bash
node scripts/quality-gate.mjs                 # typecheck + lint + full unit suite
node scripts/quality-gate.mjs --focused       # only specs touching changed files
node scripts/quality-gate.mjs --build         # add the production build
node scripts/quality-gate.mjs --json          # machine-readable, for handoff packets
```

It runs the steps **in the order this repo requires** — `gen:repo-info` first, because
`tsc` otherwise fails with `TS2307 @/generated/repo-info` on a clean tree, a fact that has
cost this team real time more than once. It reports `PASS` / `FAIL` / `SKIP` per step with
real counts, writes `reports/quality-gate.json`, and exits non-zero if anything failed.
It never reports success for a step it did not run.

Install it as a real pre-push hook once the runner quota is restored:

```bash
npm run install:git-hooks     # currently NOT installed
```

---

## 5. Definition of done

A change is done when **all** of these are true:

1. The gate is GREEN, and the exact numbers are in the handoff.
2. Every new table has write policies and a GRANT, or an explicit reason it does not.
3. Every new subscription has a cleanup test.
4. Every claim in the handoff is either backed by a command or prefixed `UNVERIFIED —`.
5. `NOT DONE:` is filled in.
6. Nothing was weakened to make a test pass.

Green gates do not prove a screen. For UI work, open it and measure the DOM at 375px, and
confirm empty / loading / restricted / failed / success states exist.

---

## 6. What is not covered here

The runner quota is an owner action. `gh` is not installed; GitHub API calls use
`git credential fill` with the stored credential. Environment-specific traps
(`GIT_CONFIG_NOSYSTEM=1 git -c credential.helper=manager`, `git -C` being blocked, nested
refs silently failing) are recorded in `.workbuddy-ai/memory/2026-09-14.md` — read that
file before re-deriving them.
