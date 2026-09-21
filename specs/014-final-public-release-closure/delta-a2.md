# Spec 014 — Phase A.2 Delta Control (LIVING SPEC)

**Status:** planning-only delta. **Nothing in this file is source code.**
**Authored:** 2026-09-21 · **Author role:** frontier reviewer / task compiler (Notion side)
**Source writer:** OpenCode remains the ONLY writer of `src/`, `supabase/`, `scripts/`, `e2e/`.

This document is **append-only**. It does not rewrite `spec.md`, `plan.md`, `tasks.md`,
`research.md`, `roadmap.md`, `reconciliation.md`, `analyze.md`, the contracts, or
`evidence/README.md`. Those artifacts remain valid; this file records only what **actually
changed** since Phase A and what was **actually missing** from it.

> **Reading order for the implementer:** `tasks.md` remains the execution surface.
> This file **overrides** `tasks.md` only where §4 or §6 explicitly says so. Everywhere
> else `tasks.md` stands unchanged.

---

## 1. Truth reconciliation — measured this pass, not inherited

| Fact | Value | How it was established |
|---|---|---|
| `origin/main` | `fe319cb6d2fb1fecb79c0934e267e4bca3785fb9` | `list_commits sha=main` |
| PR #9 | **MERGED** at `735e71c7fe8a7b8b3fa81a0311336a2fa4deb53c`, 2026-09-20T15:45:10Z | merge commit on main |
| Commits on main after PR #9 | **9**, all `gpt-engineer-app[bot]` (Lovable), 18:09Z→18:17Z | commit authors |
| Implementation branch | `implement/014-final-public-release-closure` @ `bd38ffa98e9a35d2a1b5eca5d880c209d52fd7bd` | `list_branches` |
| Branch position | 0 behind / ~22 ahead of `fe319cb6d` | last recorded reconciliation + subsequent commits |
| `agent-context/` on main | **ABSENT** | `get_file_contents` → path does not exist |
| `agent-context/` on implement branch | present, 8 files + `skills/` | directory listing |
| Curated skills | **28 directories**, matching `SKILL_MANIFEST.md` exactly | directory listing, counted |
| 014 artifacts changed since Phase A | **only `tasks.md`** (`c3c56c99`→`b78f2a2c`, 76,056→76,755 B) | blob SHA comparison |
| CI | still `RUNNER_DEAD` | no run has been green on any SHA in this repo |

### 1.1 Three facts that contradict prior control statements

**(a) PR #9 was merged at 38/38, not 42/42.** The Phase-A directive said PR #9 "must NOT be
treated as complete until the final combined membership test command proves 42/42 + typecheck
+ build." The head commit `910e13a2` records **38/38**. No artifact in this repository records a
42/42 run. The merge happened anyway. This is recorded as **finding A2-1**; it is the owner's
prerogative to merge, but the gate text and the evidence must not be left disagreeing.
Resolution is bookkeeping, not rework — see `T-014-059`'s dependency note and A2-1.

**(b) Lovable wrote directly to `main` nine times after the merge**, including a commit titled
`Work in progress` (`11db97b47ee700b147516521a1919da6d0c699a5`). The standing rule is that the
OpenCode implementer is the only source writer. Either the rule has an unstated exception for
Lovable, or `main` has an uncontrolled writer. Recorded as **OG-210**. This is not a hypothetical:
every `DEPLOYED_BROWSER` proof in this spec is measured against a build produced from `main`,
so an uncontrolled writer on `main` silently invalidates deployed evidence.

**(c) `agent-context/` and `SKILL_MANIFEST.md` do not exist on `main`.** They exist only on the
implementation branch. Any agent that boots from `main` — including a fresh Lovable session —
cannot see the skill manifest or the doctrine files. Recorded as **A2-2**.

---

## 2. Evidence-class ladder (BINDING — supersedes looser wording anywhere else)

Six classes. They are **ordered** and a claim may never be promoted without new measurement.

| Class | What it proves | What it can NEVER prove |
|---|---|---|
| `SOURCE` | the code says so | that it runs, or that it runs in production |
| `LOCAL_TEST` | it behaves correctly in vitest/node on the dev machine | real schema, real RLS, real network, real device |
| `REAL_DB` | it behaves correctly against the production Postgres/PostgREST | that any user can reach it in a browser |
| `DEPLOYED_BROWSER` | a real browser on the deployed build did it | provider-side settlement, device delivery |
| `PROVIDER` | the third party (HitPay, GA4, email ESP) confirms it | that a human received it |
| `REAL_DEVICE` | a physical handset received it | anything about other devices/OS versions |

**Rule (restated because it keeps being violated):** `CODE_READY` is **never** `VERIFIED`.
A task with `[x]` source and `[!]` runtime is an **open task**. The split must stay visible.
The `tasks.md` legend (`[ ]` queued · `[•]` working · `[x]` source done · `[✓]` runtime proven ·
`[!]` blocked) is correct and stays.

**Corollary added this pass:** a task is `[✓]` only when its **highest required class** is met,
not its lowest achieved one. `T-014-050` reached `SOURCE` on 28 surfaces; its required class is
`DEPLOYED_BROWSER`; it is therefore **not** runtime proven, and the current file records that
honestly. Keep it that way.

---

## 3. Requirement deltas — new or genuinely changed only

Existing FR-201..245 and SC-201..224 stand unchanged. The following are **additions**.

### FR-246 — Seven-destination release acceptance
Each of HOME, SESSIONS, CHATS, CLUBS, DEEN, STORE, PROFILE must have one recorded acceptance
walk on the deployed build covering: reachability, primary action, empty state, error state,
and signed-out behaviour. A tab that only renders is not accepted; its **primary action** must
complete or fail honestly.

### FR-247 — Authenticated-member denied-side coverage
The denied-side proof must be executed as a **signed-in ordinary member**, not only as `anon`.
Rationale: `anon` refusal is the easy half; a member-facing surface leaks to *members*.
`T-014-053` has already produced this for the store/order surface (18 refused / 6 no-ops /
0 accepted). FR-247 requires the same principal across the remaining inferred rows of the
91-tab matrix, plus at least one **server-function round trip** (PostgREST alone does not
exercise `useServerFn` paths).

### FR-248 — UI/Product Experience quality bar
Every customer-facing surface changed under Spec 014 must pass a composed
**UI/Product Experience Auditor** pass (see §5.2 for what that role actually is) covering:
tap targets ≥44px, no horizontal overflow at 320/360/375/390/430/768, WCAG AA contrast,
visible focus, honest empty/error states, and no dead controls. 
**A control that looks interactive and does nothing is a defect** — this is the exact class
already found twice in this spec (arrows that never disabled; compare-price field that Zod
silently stripped).

### FR-249 — Cumulative Layout Shift budget
CLS ≤ 0.1 at 320/360/375/390/430/768/1440 on the deployed PDP. 
**Current measured deployed baseline (`fe319cb6d`) FAILS four of seven widths:**
375 = 0.2104 · 390 = 0.2083 · 430 = 0.2052 · 768 = 0.1473 · (320 = 0.0055, 360 = 0.0526,
1440 = 0.0221 pass). Attribution: buy-box jumps 267px in the same frame as the video overlay;
measured hero is `home-kit-poster.webp` at 720×1280 — the portrait video poster. 
This is a **launch-blocking customer-visible defect on every common phone width**, and it is
already measured, so it is not a hypothesis.

### FR-250 — Single-writer integrity for `main`
`main` must have exactly one writer class at a time, and any other writer must be declared.
Deployed evidence is void if `main` moved between the measurement and the claim. Every
`DEPLOYED_BROWSER` and `PROVIDER` record must carry both `Repo SHA` and `Deployed SHA`, and
the evidence is invalid when they differ without an explicit note.

### FR-251 — Skill routing is binding, and only real skills may be named
Every remaining executable task carries 1–3 skills drawn **only** from the 28 directories under
`agent-context/skills/` or the 7 under `.claude/skills/`. A skill that does not exist as a
directory may not be named. Phase A named several external categories in italics as
*not available*; §6 replaces those with real names.

### FR-252 — Migration commit-ordering hazard must be discharged before support traffic
The support fan-out migration adds the value `support` to enum `notification_category`.
Postgres refuses to use a new enum value in the same transaction that created it. The migration
**must be committed before any support message is processed**, or the first customer support
message errors. This is a deployment-ordering requirement, not a code requirement.

### FR-253 — Credential rotation for the skill archive
`SKILL_MANIFEST.md` lists two `ROTATION_REQUIRED` source-archive paths
(`skills/tokenlayer-gpt5-sol/api_keys.json`, `skills/custom-api-router/config.json`). The
sanitiser excluded them from the commit and the secret scan reported 0 secret-content hits
across 37 text files, so **this is not a leak in this repository**. It is a signal that the
upstream archive held credentials. Rotation is an owner action.

### FR-254 — Preview/published parity is a permanent invariant, not a one-off test
Admin preview and the published PDP must render through the same component with only
source/mode differing. `T-014-054` proved this at `LOCAL_TEST`. FR-254 makes it a standing
invariant so a future "quick preview" fork cannot reintroduce divergence.

### New success criteria

| ID | Criterion | Required class |
|---|---|---|
| SC-225 | All seven destinations have a recorded acceptance walk | `DEPLOYED_BROWSER` |
| SC-226 | Authenticated-member denied-side: 0 accepted writes, ≥1 server-fn round trip | `REAL_DB` |
| SC-227 | CLS ≤ 0.1 at all seven widths on the deployed PDP | `DEPLOYED_BROWSER` |
| SC-228 | Zero dead controls on Spec-014-touched surfaces | `DEPLOYED_BROWSER` |
| SC-229 | Support fan-out migration applied AND committed before first support message | `REAL_DB` |
| SC-230 | Every remaining executable task carries 1–3 existing skills | `SOURCE` |
| SC-231 | Deployed SHA == repo SHA at the moment every deployed proof is recorded | `DEPLOYED_BROWSER` |
| SC-232 | Competition journeys (Flex, Team League, Tournaments) accepted end-to-end | `DEPLOYED_BROWSER` |

---

## 4. Task-state synchronisation

**Honesty note:** the counts below are transcribed from OpenCode's own commit messages and
handoff entries. **I did not re-read the full 76,755-byte `tasks.md` body this pass** (tool
output truncates it), so these are *reported* states, not states I independently re-derived
from the file. Treat `tasks.md` as authoritative if it disagrees; the deterministic recount
remains `T-014-001`'s job.

| State | Count (as reported at `4d7ffaa0`) | Subsequent movement |
|---|---|---|
| `[✓]` runtime proven | 8 | +`T-014-053` (`fff8b817`) → **9** |
| `[x]` source done | 18 | +`T-014-054` (`bd38ffa9`) → **19** |
| `[!]` blocked | 8 | `T-014-010..017`, all on OG-202 |
| `[ ]` queued | 17 | −2 → **15**, before this delta's additions |

### 4.1 Admin lifecycle T-014-053..058 — current real state

| Task | Reported state | What is actually proven | What is missing |
|---|---|---|---|
| `T-014-050` | source | 28/28 surfaces exist, 0 missing, 0 Class D | `DEPLOYED_BROWSER` half |
| `T-014-051` | source | 15 EXISTS / 2 MISSING of 17 groups; group 9 corrected to PARTIAL | deployed; FR-241 says 18 groups, file lists 17 (**A2-3**) |
| `T-014-052` | source | compare price + preorder/unlock_level built, schema-declared, 19/19 | no real save round trip; not verified at 375px |
| `T-014-053` | **runtime** | lifecycle gates (`has_orders`, `kind_locked`); authenticated member 18 refused / 6 no-ops / 0 accepted | archive/restore/duplicate not walked in a browser |
| `T-014-054` | source | preview/PDP parity 6/6, shared import seam | deployed half; build predates the work |
| `T-014-055` | queued | — | not started |
| `T-014-056` | queued | — | refund status still hardcoded `"unavailable"` |
| `T-014-057` | runtime (anon only) | 24/24 refused, flip control PROVEN on disposable PG | **authenticated principal not probed** → `T-014-059` |
| `T-014-058` | queued | — | not started |

### 4.2 Gates — register update

| Gate | Status |
|---|---|
| OG-201 CI runners | **STILL DEAD.** No SHA in this repo has CI-green evidence. |
| OG-202 HitPay sandbox credentials + webhook registration | open — blocks all 8 of `T-014-010..017` |
| OG-203 merge PR #9 | **CLOSED** by merge `735e71c7` (at 38/38 — see A2-1) |
| OG-204 Lovable Publish | open — blocks every `DEPLOYED_BROWSER` half |
| OG-205 production SQL | open — now covers `20260921090000` (support fan-out) and `20260921093000` (purchase claim) |
| OG-207 transactional email provider | open |
| OG-208 real devices for push | open |
| OG-209 HitPay live | **forbidden** until SC-210..213 |
| **OG-210 (new)** | Declare or stop the Lovable direct-to-`main` writer |
| **OG-211 (new)** | Rotate the two `ROTATION_REQUIRED` upstream credentials |
| EG-201 browser automation | partially relieved — real Chrome 153 works; bundled chromium ICU-aborts |
| **EG-202 (new)** | Seven-destination walks need the deployed build (chained to OG-204) |

---

## 5. What the "UI/Product Experience Auditor" actually is

### 5.1 It does not exist as a skill
There is **no directory** named for a UI/Product Experience Auditor under
`agent-context/skills/` or `.claude/skills/`. I will not name a skill that does not exist
(FR-251). Recorded as **A2-4**.

### 5.2 Composed definition (use this)
The role is composed from three skills that **do** exist:

| Concern | Real skill |
|---|---|
| Visual/interaction quality, layout, hierarchy, polish | `ui-ux-pro-max` |
| Contrast, focus, names, roles, keyboard | `testing-accessibility-auditor` (or `better-accessibility`) |
| Driving a real browser and asserting what rendered | `webapp-testing` / `e2e-testing` |

**Auditor pass definition (binding for FR-248):** for each surface, at 320/360/375/390/430/768,
light+dark, LTR+RTL — record (1) bodyScrollWidth == viewport width, (2) every interactive
target ≥44×44, (3) no text below 4.5:1, (4) visible focus ring on tab, (5) empty and error
states render honest copy with a working recovery control, (6) **every control that appears
interactive produces an observable effect**. Item (6) is the one that keeps catching real
defects and must never be dropped.

---

## 6. Skill routing for every remaining executable task

Only real skills. `agent-context/skills/*` unless prefixed `repo:` (= `.claude/skills/*`).

| Task | Skills (1–3) |
|---|---|
| `T-014-010..017` HitPay sandbox matrix | `engineering-payments-billing-engineer`, `security-review`, `repo:hitpay` |
| `T-014-020..023` PDP gallery gaps | `repo:ilwir-product-media-standard`, `react-patterns` |
| `T-014-024` responsive ladder | `repo:ilwir-product-media-standard`, `react-performance` |
| `T-014-025` CLS/zoom harness | `testing-performance-benchmarker`, `webapp-testing` |
| `T-014-026` media acceptance matrix | `repo:ilwir-product-media-standard`, `ui-ux-pro-max` |
| `T-014-030` capability atoms | `spec-analyze`, `react-testing` |
| `T-014-040..042` support CTA | `react-patterns`, `security-review` |
| `T-014-043` admin fan-out | `unified-notifications-ops`, `database-migrations`, `security-review` |
| `T-014-044` FCM device proof | `unified-notifications-ops`, `engineering-mobile-release-engineer` |
| `T-014-045` redaction | `security-review`, `unified-notifications-ops` |
| `T-014-046` quick actions + AI boundary | `security-review`, `react-testing` |
| `T-014-050/051` admin matrices | `spec-analyze`, `ui-ux-pro-max` |
| `T-014-052` product fields | `react-patterns`, `ui-ux-pro-max` |
| `T-014-053` lifecycle safety | `security-review`, `postgres-patterns` |
| `T-014-054` preview parity | `react-testing`, `ui-ux-pro-max` |
| `T-014-055` order operations console | `repo:ilwir-admin-orders`, `ui-ux-pro-max` |
| `T-014-056` refund truth (unhardcode `"unavailable"`) | `repo:ilwir-admin-orders`, `engineering-payments-billing-engineer`, `security-review` |
| `T-014-057` denied-side (anon) | `security-review`, `postgres-patterns` |
| `T-014-058` audit history | `repo:ilwir-admin-orders`, `postgres-patterns` |
| `T-014-059` denied-side (authenticated) | `security-review`, `postgres-patterns`, `webapp-testing` |
| `T-014-070/071` GA4 dedupe + consent | `engineering-payments-billing-engineer`, `security-review` |
| `T-014-072/073` GA4 funnel + refund | `engineering-payments-billing-engineer`, `webapp-testing` |
| `T-014-074..076` measurement | `webapp-testing`, `security-review` |
| `T-014-090..095` deployed verification | `e2e-testing`, `webapp-testing`, `ui-ux-pro-max` |
| `T-014-140` auditor harness | `ui-ux-pro-max`, `testing-accessibility-auditor`, `webapp-testing` |
| `T-014-141..147` seven destinations | `e2e-testing`, `ui-ux-pro-max` |
| `T-014-148` competition journeys | `e2e-testing`, `webapp-testing` |
| Email provider proof | `email-ops`, `security-review` |
| Native readiness (P1/P2) | `engineering-mobile-app-builder`, `apple-design`, `android-clean-architecture` |

---

## 7. New tasks (ten-field format)

### `[✓] T-014-059` — Authenticated-member denied-side completion · **P0**
- **PURPOSE:** close FR-247. `T-014-057` probed only `anon`; a member-facing surface leaks to
  *members*, so the important principal is the signed-in ordinary member.
- **EXACT FILE/AREA:** `scripts/probe-admin-denied-side.mjs` (extend, do not fork),
  `scripts/probe-admin-denied-side.authenticated.*`, `src/test/admin-91-tabs-denied-side.test.ts`
  (currently a SOURCE assertion that passes offline — repair or retire it, explicitly).
- **DEPENDENCIES:** `T-014-053` (already supplies an authenticated JWT path via
  `AUTHENTICATED_TOKEN_FILE`); `T-014-057` (probe + flip control).
- **INVARIANTS:** a missing token is a **SKIP, never a pass**. `200 + []` is a **no-op**
  (RLS hid rows), not an acceptance. A `400 PGRST204`/`22P02` is a **schema error, not an
  authorization decision** — three such bugs already produced false refusals here.
- **SKILLS:** `security-review`, `postgres-patterns`, `webapp-testing`
- **FAILURE MODES:** counting schema errors as refusals; probing with an expired token and
  recording silence as safety; forgetting the server-function lane entirely.
- **POSITIVE TEST:** every admin mutation across the remaining 25 inferred 91-tab rows returns
  refused for the member; ≥1 `useServerFn` round trip refused server-side.
- **NEGATIVE CONTROL:** the same insert, as admin, is ACCEPTED with exactly 1 row landing
  (reuse the disposable `postgres:16-alpine` flip control — it is already proven).
- **RUNTIME PROOF:** `REAL_DB` against production PostgREST + the flip control container.
- **DEFINITION OF DONE:** `probed=N refused=N ACCEPTED=0` for the authenticated principal,
  the second anchor read returns 200, the flip control passes, and the stale source-asserting
  test is either repaired or deleted with a recorded reason.

### `[x] T-014-140` — UI/Product Experience Auditor harness · **P0**
- **PURPOSE:** make FR-248 executable and repeatable instead of a matter of taste.
- **EXACT FILE/AREA:** new `scripts/ux-audit.mjs` + `specs/014-.../evidence/ux-audit/*.json`.
  Reuse the launch chain from `T-014-025` (bundled chromium ICU-aborts; real Chrome 153 works).
- **DEPENDENCIES:** `T-014-025` harness; OG-204 for the deployed target.
- **INVARIANTS:** the harness records **which browser won** in its JSON. A CDP run is labelled
  CDP and is never reported as a Playwright pass. Playwright runs delete 222 tracked files
  under `test-results/` — restore with `git checkout -- test-results`.
- **SKILLS:** `ui-ux-pro-max`, `testing-accessibility-auditor`, `webapp-testing`
- **FAILURE MODES:** auditing a local build and calling it deployed; measuring only one width;
  reporting "looks fine" without the dead-control check.
- **POSITIVE TEST:** all six §5.2 checks emit a numeric or boolean result per surface per width.
- **NEGATIVE CONTROL:** inject a 30px button and a `text-pearl/40` label into a scratch fixture;
  the harness must FAIL. A checker that never fails has not been tested.
- **RUNTIME PROOF:** `DEPLOYED_BROWSER`.
- **DEFINITION OF DONE:** harness runs unattended, emits per-surface JSON, and its own negative
  control is demonstrated to fire.

### `[!] T-014-141..147` — Seven-destination acceptance · **P1** (P0 for STORE)
One task per destination: `141` HOME · `142` SESSIONS · `143` CHATS · `144` CLUBS · `145` DEEN ·
`146` STORE · `147` PROFILE.
- **STATUS:** BLOCKED(OG-204) — `DEPLOYED_BROWSER` proof requires a published candidate.
  No walk can be recorded against a build that does not contain T-014-140's fixes.
- **PURPOSE:** FR-246 / SC-225. A tab that renders is not a tab that works.
- **EXACT FILE/AREA:** `e2e/seven-destinations.spec.ts` (new), one describe block per tab.
- **DEPENDENCIES:** `T-014-140`; OG-204; EG-202.
- **INVARIANTS:** each walk asserts reachability, **primary action completes or fails honestly**,
  empty state, error state, signed-out behaviour. DEEN (`145`) additionally requires accuracy
  review — prayer/qibla correctness is a trust surface, and the JAKIM foreign-city gate already
  exists; do not regress it.
- **SKILLS:** `e2e-testing`, `ui-ux-pro-max`
- **FAILURE MODES:** asserting on a loading skeleton; treating a redirect to `/login` as a pass
  for an authenticated walk; screenshotting without asserting.
- **POSITIVE TEST:** primary action of each tab observably succeeds for a seeded persona.
- **NEGATIVE CONTROL:** signed-out run of the same walk must be refused or redirected, never
  silently succeed.
- **RUNTIME PROOF:** `DEPLOYED_BROWSER`.
- **DEFINITION OF DONE:** seven recorded walks, each with its five assertions and its signed-out
  counterpart.

### `[!] T-014-148` — Competition journeys acceptance · **P1**
- **STATUS:** BLOCKED(OG-204) — same gate as T-014-141..147.
- **PURPOSE:** SC-232 — Flex League, Team League, Tournaments, club creation/join, session
  host/join/check-in, membership purchase.
- **EXACT FILE/AREA:** `e2e/competition-journeys.spec.ts` (new); reads only, plus seeded personas.
- **DEPENDENCIES:** `T-014-141..147`; membership work already merged via PR #9.
- **INVARIANTS:** **do not create QA leagues/sessions in the production database** — that has
  been the standing constraint all along. Use existing fixtures or a seeded persona lane.
  Flex self-attendance must stay gated to accepted/attended matches (consent cannot be skipped).
- **SKILLS:** `e2e-testing`, `webapp-testing`
- **FAILURE MODES:** mutating production competition data; asserting standings from a cached view.
- **POSITIVE TEST:** each journey reaches its terminal state for the persona.
- **NEGATIVE CONTROL:** a non-participant cannot advance another player's match state.
- **RUNTIME PROOF:** `DEPLOYED_BROWSER`.
- **DEFINITION OF DONE:** every journey walked or explicitly recorded as blocked with its gate id.

---

## 8. Carried forward unchanged (explicitly NOT re-opened)

Spec 013 untouchables still bind: `calculateCommerceQuote()`, the HitPay webhook route, the order
state machine, `restock_order_items` and its privileges, existing RLS policies, paid orders, and
everything under Specs 001–012 — except the two landed exceptions (pending-only paid CAS;
physical-only restock scope). **Never reconstruct the 58 KB webhook in a sandbox.**

All historical evidence in `evidence/`, `reconciliation.md`, and `analyze.md` is preserved.
Nothing in this delta deletes, supersedes, or rewrites a recorded measurement.
