# Quickstart: Validating the Connected Competition Platform

**Created**: 2026-09-01 · Companion to `plan.md`.

How to prove each phase actually works. **Green tests are not proof** (Constitution
Principle IV) — every phase below pairs a test gate with a rendered or measured check.

Nothing here has been run. This is the validation guide, not a report.

---

## Prerequisites

```bash
npm install
```

The three gates, run for every phase:

```bash
npx vitest run --project unit
```

```bash
./node_modules/.bin/tsc --noEmit --pretty false
```

```bash
npm run build
```

**Baseline at `67b6e5aa5`**: 4,672 unit tests passing, TypeScript clean, build clean.
A phase that lowers any of those three has regressed regardless of what it added.

> `npx vitest run` alone is hijacked by the storybook workspace. `--project unit` is
> required.

---

## Phase A — vocabulary, pricing, retry

**Prove the rename is complete, not partial.**

```bash
grep -rn "Flex Ladder" src/ --include=*.ts --include=*.tsx
```

Expected after Phase A: **zero matches** (12 today). Then:

```bash
grep -rn "flex_ladder\|flexLadder" src/ --include=*.ts --include=*.tsx
```

Expected: zero (8 today). No database value contains "ladder" (research R1), so no
migration is involved and no data check is needed.

**Prove pricing is not forked.**

```bash
grep -rn "0.10\|0.05\|elite.*10\|pro.*5" src/lib/competition-pricing.ts
```

Expected: **no discount percentages literal in the file.** The only permitted source is
an import of `memberDiscountPct` from `store-pricing.ts` (Principle II). A literal here
is the violation this check exists to catch.

**Rendered check**: open Compete at 360 px and at desktop. Each of the three gateways
shows its sport icon, the new name, and no horizontal page scroll (FR-064, FR-152).

---

## Phase B — the section shell

**Prove there is exactly one render site.**

```bash
grep -n "<NextSession\|<Competitions\|<Roster\|<Announcements\|<Rankings\|<SocialLinks" "src/routes/clubs.\$clubId.tsx"
```

Today: 12 matches across three sites. Expected after Phase B: **zero direct matches** —
every section renders through one `.map()` over `visibleSections()`.

**Prove the order is stable across all eight states.** A unit test asserts
`visibleSections()` returns 17 slots in `position` order for: owner · member ·
non-member · private club · empty · loading · failed · unavailable. Same length, same
order, eight times (contract C1 rows 1–3).

**Rendered check**: the same club viewed as owner and as a signed-out visitor shows
sections in the same relative order. Sections differ in content; none jumps position.

> **Blocked on R1.** Nine of the seventeen slots have no data source and would render
> `unshipped`. Phase B must not start until the owner decides whether to ship all
> seventeen or only the eight with sources (FR-016c permits either). See `research.md`
> R8.

---

## Phase C — weather, navigation, session state

**Prove no bare degree symbol survives.**

```bash
grep -rn '}°`\|—°\|}\\u00b0' src/components/sessions/WeatherCompanion.tsx
```

Today: two matches (`:168`, `:219`). Expected after Phase C: zero. Every temperature
renders through `formatTemp()`, which cannot return a unitless string (contract C4).

**Rendered checks**, in the browser:

| Check | Expected | Requirement |
|---|---|---|
| Temperature on a session card | `29°C` or `84°F`, never `29°` | FR-075 |
| Unit toggle | Visible at the point of use, next to the existing AQI toggle | FR-076 |
| Forecast attribution | Source and update time both visible | FR-077 |
| An indoor session | Sheltered messaging, not an outdoor forecast — **already correct today**, confirm it did not regress | FR-079 |
| Location permission denied | Manual city fallback, permission state explained | FR-079b |
| `Navigate` with no maps app | Full address plus a copy button — **never a tap that does nothing** | FR-079f |
| A session the viewer joined but did not attend | Two distinct states, not one badge | FR-079r |
| Session time | A named timezone is present | FR-079u |

FR-079f is the one to test by breaking it deliberately: block the handoff and confirm
the address and copy button appear.

---

## Phase D — motion

**Prove reduced motion is not merely "animation removed".**

For each of the eight presets, with `prefers-reduced-motion: reduce` set in the
browser: the state change is still communicated. A user who cannot see animation must
still learn that the payment succeeded, the team qualified, or the session went Golden
(FR-163, FR-167).

**Prove the budget**, per preset:

```bash
npx vitest run --project unit -t "motion preset duration"
```

Asserts `durationMs ≤ 250` for all eight (contract C5 row 3).

> **The frame budget is unmeasured.** FR-164 requires each motion to hold on a
> low-power mobile device; no device, baseline, or measurement method has been chosen
> (`research.md` R6). This check verifies the declared duration, **not** real-world
> performance. Do not report FR-164 as verified on the strength of it.

---

## Phase E — after the owner applies M1–M5

**These checks are meaningless until the owner has applied the migrations.** Migrations
are owner-gated (Principle VI); this session does not apply them.

**Prove M1 fixed the real bug.** Open a club page as a signed-in member. Crew and
Rankings render people, not "Couldn't load". That screenshot is the evidence — the unit
tests could not have caught this, because the failure is a missing declared foreign key
in the live database, and mocked reads never touch it.

**Prove the pre-migration window is honest.** Before applying M3, the Teams section
must render "not available yet", never an empty list implying the club fields no teams
(FR-017). Note the trap: `PGRST200` is not `42P01`/`42703`, so without the explicit
classification from contract C2 row 4 this renders a red `failed` instead. **Check this
before the migration, not after — after, it is unobservable.**

**Prove affiliation was not inferred.** After M3:

```sql
-- read-only
select count(*) from league_teams where club_id is not null;
```

Compare against the count of club-run leagues. A team whose club came from an adjacent
relationship rather than a claim is a Principle XII violation, and it is much cheaper to
catch here than after standings publish.

**Prove the playbook followed the user.** Complete the playbook, then sign in on a
second device. It stays complete (FR-131, US10).

---

## Phase H — live evidence

The gate that separates "in main" from "live for customers" (Principle I, FR-143).

| Evidence | How | Requirement |
|---|---|---|
| Published build | Confirm the commit actually deployed — **U3 is open** | FR-143 |
| Live database | The §12 FK diagnostic, run in the Supabase SQL editor — **U1 is open** | FR-011 |
| Payment | A HitPay **sandbox** end-to-end cycle: paid → receipt → refund → webhook retry. Live credentials are never entered, invented, changed, or committed | FR-033, FR-037 |
| Notification | One real push through the live path, quiet hours evaluated in Kuala Lumpur time | FR-130 |
| RTL | Arabic and Urdu rendered on Compete, in a browser | FR-141 |
| Locale parity | Key counts compared across all seven dictionaries — **U4 unmeasured** | FR-061 |

**Report format** (Principle XV): `DID:` / `EVIDENCE:` / `NOT DONE:` / `NEXT:`, with
each claim labelled VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, or NOT DONE.
`NOT DONE:` must not be empty.

---

## NOT DONE

- **None of these checks has been run.** This is the validation guide, not a result.
- Phases E and H depend on owner-gated actions that have not been taken.
- U1–U5 are all open; four of the checks above cannot complete until they close.
- The Phase D frame budget has no measurement method, so FR-164 has no check here that
  would actually verify it — only one that verifies the declared number.
- No browser session was run against any surface in this document.
