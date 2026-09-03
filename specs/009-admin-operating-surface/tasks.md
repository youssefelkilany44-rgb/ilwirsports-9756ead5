# Tasks: 009 — The Admin Operating Surface

**Spec:** [spec.md](spec.md) · **Plan:** [plan.md](plan.md) · **Base:** `main` @ `725a5d48e`

**Deployed SHA is currently UNREADABLE** — `/version.json` returns `build: "unknown"`,
`branch: "<no-branch>"`. Spec 008 T016 fixes it. Until then every record here writes
`SHA: UNKNOWN`, never a guess.

## The bar for every task in this spec

A tab is **not** audited by reading its source. `readFileSync` + `toContain` proves a string
exists in a file; it proves nothing about what an operator sees. Every row below is satisfied
only by opening the tab. Spec 007 FR-043 applies in full.

---

## Phase 1: Classify all 91 tabs (P1) — breadth first, per §8 Q1

One row per domain. Each produces a table: route · domain · class A/B/C/D · what renders ·
what the controls do · evidence · SHA. Record into
`specs/009-admin-operating-surface/inventory/<domain>.md`.

- [ ] T001 [P] [US1] Classify the 22 **system, diagnostics and health** tabs listed in spec §1.1 into `inventory/system.md`. **Control:** at least one tab must be classified B or C, or state explicitly that all 22 render real data — an all-A result with no negative finding is not credible and must be defended
- [ ] T002 [P] [US1] Classify the 11 **SEO and content** tabs into `inventory/seo-content.md`, including whether `articles` (0 rows) presents as an honest empty state (FR-014). **Control:** dispatch one job from `seo-dispatch` or `seo-scan` and confirm the reported outcome matches the real one (FR-015)
- [ ] T003 [P] [US1] Classify the 8 **notification** tabs into `inventory/notifications.md`. **Control:** `notifications.deep-link-tester` must be exercised against a route that does not exist and must report the failure honestly
- [ ] T004 [P] [US1] Classify the 9 **people and access** tabs into `inventory/people-access.md`. **Control:** `permissions-test` and `authorization-outcomes` must be checked against a real denial, not a simulated one
- [ ] T005 [P] [US1] Classify the 7 **money** tabs into `inventory/money.md`. HitPay **sandbox only**; never trigger a real payout or refund. **Control:** `payments-health` must be compared against a known-good and a known-bad payment
- [ ] T006 [P] [US1] Classify the 8 **competition** tabs into `inventory/competition.md`. **Control:** `competitions-queue` must be checked with the queue both empty and non-empty
- [ ] T007 [P] [US1] Classify the 5 **venues and places** tabs into `inventory/venues.md`. **Control:** the city-lookup class of bug is known here — probe with `"KL"`, `"Kuala Lumpur, Malaysia"` and a Klang Valley suburb before concluding a surface is empty
- [ ] T008 [P] [US1] Classify the 7 **analytics** tabs into `inventory/analytics.md`. **Control:** cross-check one number on each tab against the underlying table; a metric that cannot be reconciled is class B or D, never A
- [ ] T009 [P] [US1] Classify the 6 **auth and shell** tabs plus the 8 **other** tabs into `inventory/shell-and-other.md`. **Control:** `admin.features` must be checked against the real flag resolution order — DEFAULTS is the last resort and is what a new browser paints
- [ ] T010 [US1] Consolidate all nine inventories into `inventory/README.md` with the full 91-row table and per-class counts (FR-001, SC-001). **Control:** the row count must equal 91 exactly; any tab missing from the nine files is a gap, not a rounding difference

## Phase 2: Truthfulness (P1)

- [x] T011 [US1] Label every class-D surface on screen as demo or placeholder, starting with `src/routes/admin.security-findings.tsx` — it is intentionally localStorage and must say so, not be removed (FR-002, SC-002). **Control:** a test asserting no surface backed by localStorage renders without its demo label
- [ ] T012 [P] [US1] Replace every fabricated or placeholder value found in Phase 1 with an honest empty state naming what would appear and why it is absent (FR-003). **Control:** a test asserting no admin surface renders a hardcoded sample row, and that an empty result renders the empty state rather than a zero-value table
- [ ] T013 [US1] For every class-B tab, fix the read and prove the fix by rendering the tab with real data. **Control:** confirm the query projects every field the component reads (FR-004) — the "One×30" class of bug is invisible to mocked tests

## Phase 3: Controls that control (P1)

- [ ] T014 [US2] For every class-C control found in Phase 1, either make it act or remove it (FR-005, SC-003). Record each decision with its route and control name. **Control:** a control retained must be shown producing an observable effect — a row written, a state changed, a job dispatched
- [ ] T015 [P] [US2] Ensure every destructive admin action confirms first and writes an audit row naming the actor (FR-006). **Control:** cancel the confirmation and prove nothing was written

## Phase 4: Access proven from the denied side (P1)

- [x] T016 [US4] Prove every in-scope tab refuses a non-admin at runtime, with a real Postgres `42501` or equivalent HTTP refusal, recorded in `evidence/denied-side.md` (FR-008, SC-004). **A source-file read or a mocked client does not satisfy this row.** Never print emails, names, IDs, coordinates or tokens (FR-009)
- [x] T017 [P] [US4] Confirm every admin mutation is authorised server-side, not only in the client (FR-007). **Control:** call one mutation directly, bypassing the UI, as a non-admin; it must refuse


## Phase 5: Presentation (P2)

- [ ] T018 [US3] Prove every in-scope tab is operable at 375px with no horizontal page scroll and wide tables scrolling inside their own container (FR-010, SC-005). Measure `scrollWidth > clientWidth`; a screenshot is not a measurement. **Control:** deliberately widen one table beyond its container and confirm the check catches it
- [ ] T019 [P] [US3] Bring every in-scope tab to the app's contrast and minimum-size standards, measured against the actual background behind the text, including gradient stops (FR-011). **Control:** `contrast-wcag-aa.test.ts` must fail when a low-contrast value is reintroduced on an admin surface
- [ ] T020 [US5] Group the 91 tabs into the nine domains of spec §1.1 in the admin navigation, each named in plain language (FR-012, SC-006). **Control:** every one of the 91 routes resolves to exactly one domain group; a route in zero groups or two groups fails the check
- [ ] T021 [P] [US5] Give every in-scope tab a one-line purpose statement (FR-013). **Control:** a test asserting no in-scope tab has a blank purpose line

## Phase 6: Gate (P2)

- [ ] T022 Write `specs/009-admin-operating-surface/analyze.mjs` asserting: 91 rows classified, zero unclassified, zero unlabelled class-D, zero remaining class-C, and every FR referenced by at least one task. **Control:** the gate must be observed failing on a deliberately removed row before it is trusted (SC-007)

---

## Dependencies

```
Phase 1  T001-T009 fully parallel -> T010 consolidates
Phase 2  after T010
Phase 3  after T010
Phase 4  independent of 2 and 3, after T010
Phase 5  after Phase 2 (do not restyle a tab whose data is wrong)
Phase 6  last
```

## Task count

22 tasks. Phase 1 is nine parallel classification passes and is the whole deliverable of the
first wave — the owner cannot currently tell which tabs are dead, and T010 answers that.
