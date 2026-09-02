# Quickstart — validating 007

Runnable scenarios that prove the programme's claims. Each states its prerequisite, its
command, its expected outcome, and **its negative control**. A scenario without a passing
control proves nothing.

## Prerequisites

```bash
cd D:/app/ilwirsports2/_codex_work/workspace-move-recovery
```

Gates, in the only correct forms:

```bash
npx vitest run --project unit
```

```bash
./node_modules/.bin/tsc --noEmit --pretty false
```

```bash
npm run build
```

`npx vitest run` without `--project unit` is hijacked by the storybook workspace. `npm run build` needs a shell with `bash` for its prebuild wrapper — a failure there is an environment artefact, not a regression.

**Deployment state first, always.** Constitution principle 1: GIT ≠ LIVE.

```bash
curl -s https://ilwirsports.app/version.json
```

Every scenario below marked *live* is invalid until the `build` field matches the SHA carrying the work.

---

## S1 — Registry inventory (FR-001, contract C3)

**Prerequisite:** none. This is W0 and gates every guide task.

**Expected:** a checked-in inventory naming total entries, a count per `guideStatus`, and the explicit list of surfaces lacking a full guide.

**Control:** the generating check fails if fewer than a floor number of entries parse. Delete an entry and confirm the count drops; a report that cannot fail is not a report. Model it on `src/test/all-routes-mounted.test.ts`, which fails if fewer than 300 route files parse.

**Do not proceed** to any guide task until this exists. Writing guides for surfaces it did not name is the filler the constitution forbids.

---

## S2 — Admin resolution (FR-002, FR-003)

**Expected:** a contextual URL resolves to the contextual entry, not its parent.

**Controls, both required:**
- the parent URL alone must **not** resolve to the contextual entry;
- a sheet parameter without its required identifier must fall back to a safe parent, never to a detail guide;
- a nonsense admin path must resolve to **no** entry.

Probe the URL and assert the resolved id. Never read the registry definition and call it proof — this programme has already shipped a handler that compiled and returned 404 in production.

---

## S3 — Player Command Center URL state (FR-004)

**Expected:** set each filter — query, signup range, suspended-only, include internal/test, account kind, page, city — then copy the URL, open it in a clean browser context, and see the identical view.

**Control:** browser back and a hard reload both reproduce the view. A filter that survives only because React state is alive fails this scenario.

---

## S4 — Auth-event rate limiting (FR-032)

**Prerequisite:** the throttle exists at the server boundary in `src/lib/auth-log.functions.ts`.

**Expected:** driving the endpoint past its threshold sheds further logging.

**Control, mandatory:** a genuine user must still authenticate successfully while shedding is active. Only the *logging* is shed, never the authentication. A rate limiter that blocks sign-in has replaced one defect with a worse one.

---

## S5 — Host and participant truth (FR-010 – FR-013, contract C1/C2)

**Expected:** the host appears once, as Host, never in the participant roster; chips match the session type exactly.

**Controls:**
- a host who is also playing appears **once**, not twice;
- flipping the include-host setting changes the participant count by exactly one;
- every chip corresponds to a real record — read the row, then assert the chip.

**Idempotency:** run every host action twice; the second must be a no-op (contract C5).

---

## S6 — Seven-tab sweep (FR-035) · *live*

**Prerequisite:** the owner has published, and `/version.json` reports the SHA carrying this work.

**Expected:** Home, Sessions, Chats, Clubs, Deen, Store, Profile each pass under cold load, signed out, signed in, slow network, and 375px width — with no blank screen, no wrong redirect, no dead control.

**Control:** deliberately break each state — bad slug, no token, offline, revoked session — rather than waiting to encounter it. A state never exercised is a state never proven.

Capture console errors and failed network requests per tab.

---

## S7 — Visual and accessibility pass (FR-036 – FR-038, SC-010)

**Expected, measured not judged** (research.md R6), at 375px and desktop, in LTR and RTL:

- no horizontal overflow — `scrollWidth > clientWidth` is false on the page body;
- computed contrast meets WCAG 2.1 AA;
- focus order is sensible and every control is keyboard reachable;
- tap targets meet minimum size at 375px;
- heading hierarchy has one `h1` and no skipped levels;
- every empty state names a next action rather than showing a bare "no results".

**Control:** the repository's `contrast-wcag-aa.test.ts` must fail when a low-alpha class is introduced. It has already caught two real regressions this way, so verify it still bites before trusting a pass.

A screenshot may accompany a measurement. It may never replace one.

---

## S8 — No fabricated data (SC-008)

**Expected, each with a control:**

| Surface | Assert present | Assert **absent** |
|---|---|---|
| Growth Atlas (FR-005) | a pin for a normalised city | any pin for an unknown city — it reads "Location not available" |
| Mosque layer (FR-019) | real mosque data | any invented pin |
| XP sources (FR-023) | every displayed source maps to a real award rule | any source with no rule behind it |
| Ad slots (FR-027) | only approved units render | the sentinel `REPLACE_WITH_REAL_SLOT_ID` renders nothing — `adslot-no-slot-null.test.tsx` already proves this |
| MVP (FR-025) | profile headline count | equals the history count, with no double-count across session, game and tournament paths |

---

## S9 — SECURITY DEFINER sweep (FR-033) · owner-executed

**An agent authors the enumeration SQL and the expected-state assertions. Only the owner runs it.**

**Expected:** every SECURITY DEFINER function listed with owner, `search_path` and grants; PUBLIC execute revoked where unnecessary; audit identity correct through request-scoped calls.

**Error codes to map rather than guess:** `42703` column missing · `42P01` relation missing · `22P02` failed cast · `42501` RLS or grant denial.

**Never print a secret value.** Presence checks only.
