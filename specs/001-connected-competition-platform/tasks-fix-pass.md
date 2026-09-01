# Fix Pass — defects found by coordinator browser + repository verification

**Created**: 2026-09-02 · **Source**: live browser verification at `http://localhost:8082`
plus repository checks after `IMPLEMENTATION_READY: ILWIR-A1-20260902`.
**Audience**: written so a cheaper model can execute without further context.
Every task names the exact file, the exact line, the exact symptom, and how to prove it fixed.

**Read this first.** Two of these defects passed 4,826 unit tests, `tsc` exit 0 and
`npm run build` exit 0. Green gates did not catch them. One was found by *looking at the
page*, the other by asking *"does the code do what the task said?"*. When you finish,
verify the same way: open the page, and re-read the task text.

---

## Phase 1: Setup

- [ ] T200 Start the dev server with `npm run dev` and confirm the port it prints. Vite falls back to 8081/8082 when 8080 is taken — use the port in the log, not the one you expect
- [ ] T201 Confirm the `clubs` feature flag is ON before testing: the wizard is wrapped in `<FeatureGate feature="clubs">` in `src/routes/clubs.new.tsx:27`. It is enabled in production. If you see a "COMING SOON" screen you are looking at a stale `.output/public` build, not the dev app — hard-reload

---

## Phase 2: US8 — the club wizard shows "STEP NAN OF 11"

**Goal**: a first-time visitor to `/clubs/new` sees "STEP 1 OF 11" and the step-1 form.
**Independent test**: open `/clubs/new` in a browser with no saved draft. The header must
read `STEP 1 OF 11` and the first step's fields must render.

**The symptom, verified in the browser**: `/clubs/new` renders the literal text
`STEP NAN OF 11` and the wizard body is empty — only a CONTINUE button appears between
the header and the footer.

**The cause chain, already traced for you:**

1. `src/lib/wizard/drafts.functions.ts:92` — `loadWizardDraft` returns `null` when the
   user has no saved draft. That is the normal first-visit case, not an error.
2. `src/lib/wizard/use-wizard-draft.ts:83-90` — `resume()` types that result as an object
   and calls `setStep(draft.step)` with **no null check**. When `draft` is null or
   undefined, `step` becomes `undefined`.
3. `src/lib/wizard/WizardShell.tsx:54` — renders
   `labels.stepOf.replace("{n}", String(step + 1))`. `undefined + 1` is `NaN`, and
   `String(NaN)` is the string `"NaN"`. That is what the user sees.
4. `steps[NaN]` is `undefined`, which is why the step body renders nothing.
5. `src/routes/clubs.new.tsx:48` — `resume().catch(() => {})` swallows the failure
   silently, with a comment saying to ignore a missing table in dev. Nothing is logged.

- [ ] T202 [US8] In `src/lib/wizard/use-wizard-draft.ts`, make `resume()` return early and leave state untouched when the loaded draft is null, undefined, or has a non-numeric `step`. Do not set state from a missing draft
- [ ] T203 [US8] In `src/lib/wizard/WizardShell.tsx:54`, clamp the displayed step: coerce a non-finite step to `0` before rendering, so this class of bug can never again print `NaN` to a user. Use `Number.isFinite(step) ? step : 0`
- [ ] T204 [US8] In `src/routes/clubs.new.tsx:48` and in the equivalent call in `src/routes/clubs_.$clubId.teams.new.tsx`, stop swallowing the resume error. A missing draft is a normal result and must not reach `catch`; a real failure must be surfaced, not hidden behind an empty arrow function. Remove the stale comment about a missing table in dev — the table is live in production
- [ ] T205 [P] [US8] In `src/test/wizard-draft.test.ts`, add a case asserting that when `loadWizardDraft` resolves `null`, `step` stays `0` and the rendered label contains `"1"` and never the substring `"NaN"`
- [ ] T206 [P] [US8] Create `src/test/wizard-shell-step-label.test.ts` asserting `WizardShell` never renders the substring `"NaN"` when passed `step` values of `undefined`, `null`, and `NaN`
- [ ] T207 [US8] Verify in a real browser, not only in tests: open `/clubs/new` with no draft, confirm the header reads `STEP 1 OF 11`, and confirm the step-1 fields are visible. Paste the header text you saw into your handoff

---

## Phase 3: US13 — roster rules are enforced only in the browser

**Goal**: the per-sport roster limits of FR-050 cannot be bypassed by a direct POST.
**Independent test**: call the team-creation server function directly with a roster of 25
football players. It must be rejected server-side.

**The symptom**: T130 is ticked and its text reads "enforces the per-sport roster rules of
FR-050 **server-side** before the wizard can advance". The implementation is client-only.

**The evidence**: `src/lib/roster-rules.ts` exports two plain functions, `rosterRule` and
`validateRosterSize`. There is no `createServerFn` in the file. Its only non-test callers
are `src/components/clubs/team-wizard-steps.tsx:306` and `:403` — a React component. The
browser is the only thing enforcing the limit, so any client that skips the wizard and
posts directly creates a team with an illegal roster.

- [ ] T208 [US13] Import `validateRosterSize` from `@/lib/roster-rules` into the server function that actually creates the team (the `registerForLeagueSeason` path used by `src/routes/clubs_.$clubId.teams.new.tsx`) and reject the request there. Reuse the existing function — do not write the sport limits a second time, and do not copy the numbers into the server file
- [ ] T209 [P] [US13] Add a test proving the server path rejects an illegal roster **without any client involvement**: call the server function with 25 football players and assert it throws or returns an error
- [ ] T210 [US13] Only after T208 and T209 pass, leave T130 ticked. Until then set it back to `- [ ]` in `specs/001-connected-competition-platform/tasks.md`. The checkbox is the ledger — a client-side check does not satisfy a task whose text says server-side

---

## Phase 4: Verified correct — do not "fix" these

- [ ] T211 Read this phase before touching anything else, so you do not waste a cycle
- **T018 is genuinely complete.** `grep -rn "Flex Ladder" src/` returns 3 hits and `flex_ladder|flexLadder` returns 4, but **all 7 are inside `src/test/compete-vocabulary.test.ts`**, which must contain those strings in order to assert their absence. Product code is clean. Do not "remove" them — deleting them removes the guard
- **The 360px layout is fine.** Measured on the running app at 360x780: the bottom nav sits at y=692 with height 88 (correctly pinned), there are zero collisions between all 7 nav items, and there is no horizontal overflow. Screenshots of this app can look clipped; trust `getBoundingClientRect()`, not the picture
- **The `clubs` feature flag is ON in production.** Verified against the live `feature_flags` table

---

## Phase 5: RTL — real, and separate from layout

**Goal**: no English sentence renders with its full stop on the wrong side.
**Independent test**: set the browser to Arabic, open `/compete`, and read the hero subtitle.

**The symptom**: with `lang="ar"` and `dir="rtl"`, untranslated English strings render with
their punctuation displaced. `/compete` shows `.Climb divisions. Win cups. Earn your ring`
— the full stop jumps to the left of the sentence. This is correct bidi behaviour applied
to a string that should have been translated.

- [ ] T212 [P] Find every string on `/compete` and `/clubs/new` that still renders in English under `lang="ar"`. For each, either add the missing `ar` and `ur` dictionary entries in `src/lib/i18n.tsx`, or wrap the node in `dir="ltr"` when it is a proper noun that must stay Latin
- [ ] T213 [P] Add a test asserting the seven dictionaries have no missing keys relative to `en` for the compete and club-wizard namespaces

---

## Dependencies

- Phase 1 before everything
- Phase 2, Phase 3 and Phase 5 are independent of each other and may run in parallel
- Phase 4 is reading only

## MVP

**Phase 2 alone.** `STEP NAN OF 11` is on the first screen of a brand-new user's first
club. It is the only defect here that a user sees before anything else works.

## Gates before handoff

```
npx vitest run --project unit      # NOT plain `vitest run` — storybook hijacks it
./node_modules/.bin/tsc --noEmit --pretty false
npm run build
```

Then open `/clubs/new` in a browser and state the header text you saw.
Tick each box in the same commit as the work.
