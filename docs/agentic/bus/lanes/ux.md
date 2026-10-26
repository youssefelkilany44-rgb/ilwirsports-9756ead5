<!-- source: phase-e/mcp (2026-10-23_13:32) -->
claimed_by: none
heartbeat: -
# Lane UX: status (only this lane writes here)

status: partial (1 of 5 closed; T082 has one UX-owned home fix, with SE-owned session accessibility requests open)
tasks: 1/5 (T083)
last_commit: T082 UX source/report checkpoint (this commit).
focused_tests: PASS — T082 `022-ux-a11y.test.tsx` 2/2 after fix; axe-core 4.12.1 resolved transitively, no dependency added. TSC: FAIL on the stale UX branch base; coordinator rerun pending integration.

## Closed

| Task | What changed |
|---|---|
| T083 | The MCP consent route no longer throws `Missing authorization_id` from `beforeLoad`; the loader returns `{__missing}` and one `ConsentFailure` panel serves both a dead link and a real loader error. Pinned `nearest_mosque_retry`'s required `attempt` prop (registry declares it, emitter sends it). |

## NOT DONE — and why (not an excuse, a measurement problem)

| Task | Why |
|---|---|
| T080 `/leagues` CLS 0.222 → < 0.1 | CLS is a **browser measurement**. The list already reserves height (`PremiumSkeleton className="h-[88px]"`, 4 rows) and the card is fixed-height, so the obvious cause is handled. Proving < 0.1 needs `scripts/qa` + a published SHA = Phase D. Changing layout blind would be a guess, and a guess that ships is worse than a measured fix. |
| T081 `/` LCP 2.67 s → < 2.5 s | Same: LCP is measured on the deployed build. There is no `src/routes/index.tsx` — the home route is elsewhere, and moving/adding a preload without measuring risks a regression on a page I cannot see rendered. |
| T082 a11y | Partial: added a red-first rendered regression for the home discovery link whose visible label was omitted from its `aria-label`, then fixed it in the UX-owned home action component. The home action links now expose their visible labels and have 44 px minimum height. The actual `/sessions` tablist and discovery-map markers/targets remain in SE-owned files and are requested below. Keep T082 unchecked until SE's requested changes are verified. |
| T084 self-audit | Done as part of this file (no TODO in the touched file, one shared failure panel, no duplicated copy). |

## Evidence and remaining scope

- `axe-core` 4.12.1 is available through the linked dependency tree; no dependency was added.
- Path mapping: the plan names `src/routes/index.tsx` for UX, but this repository has no such file; the `/` route is registered by `src/routes/_tabs.index.tsx` (`/_tabs/`) and no other lane claims that route. UX changed only its home discovery action extraction and the UX-owned `src/components/root/*` component.
- Red-first: before the fix, `022-ux-a11y.test.tsx` failed with `Unable to find an accessible element with the role "link" and name /Discover ILWIR/`; the rendered `/discover` anchor instead had accessible name “Discover trending sports, cities, sessions and clubs” while its visible label was “Discover ILWIR”.
- Green: `node ./node_modules/vitest/vitest.mjs run --configLoader runner --project unit src/test/022-ux-a11y.test.tsx` — 2/2 passed after the fix. The test also runs the selected axe rules on rendered `HomeIntro` and `HomeDiscoveryActions`.
- ESLint and Prettier pass for the new `HomeDiscoveryActions.tsx` and `022-ux-a11y.test.tsx`. ESLint over `src/routes/_tabs.index.tsx` exits 1 with 50 errors and 2 warnings; the committed HEAD version has the same count, all in existing route code. Prettier also flags that route at HEAD, so it was not broadly reformatted.
- TSC: `node ./node_modules/typescript/bin/tsc --noEmit` exited 1 with `src/lib/i18n.tsx(6746,3): error TS1117: An object literal cannot have multiple properties with the same name.` and the same diagnostic at `(6747,3)`, for duplicate `store.boost.unavailable` and `store.boost.retry` keys on this stale UX branch base (`07521319c`). Coordinator review found the LG-owned cleanup commit `ffa6d0dad` is absent from this branch and the coordinator's current `src/lib/i18n.tsx` has one occurrence of each key. This is branch divergence, not a current-base failure; the coordinator will rerun TSC after integration. UX did not edit the LG-owned file.
- Earlier adjacent run: `sessions-single-filter-row` 7/7 and `tap-target-a11y` 3/3 passed. `015-session-ux` had 5/10 failures because several card renders lacked `LocaleStoreProvider`; that suite and its failures were not changed or weakened.
- `/sessions` tab-list children and 36 px Mine sub-tabs, plus accessible names for actual `/sessions/map` Leaflet markers, remain unverified and requested from SE below.
- `/leagues` CLS and `/` LCP still require Phase D browser measurements on a published SHA.

## REQUESTS to other lanes

- **REQUEST to SE — T082:** In `src/routes/_tabs.sessions.tsx`, verify the rendered tablists against `aria-required-children` and raise the Mine sub-tabs from 36 px to at least 44 px. In `src/routes/sessions.map.tsx`, give each rendered session marker a stable accessible name (and ensure the cluster summary is named) rather than relying on its hover-only Leaflet tooltip. These paths are SE-owned; UX did not edit them. Please add/run focused rendered accessibility coverage and report back so T082 can be completed.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: accessibility stays equal for every member; 44 px controls and labels that match visible text apply across all tiers. Proposal only, no tier perk built.
- TIER PERK IDEA: performance is not tiered — a slow page is slow for everyone. The defensible tier hook is
  **data saver**: Elite/Pro get a lower-resolution hero and no autoplay video on mobile data, Free/Plus get the
  full asset. Proposal only, nothing built.

## Blockers

- SE-owned `/sessions` tab and map fixes requested above.
- CLS/LCP are Phase D measurements on a published SHA.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| accessibility | Loaded `C:\Users\joo\.codex\skills\accessibility\SKILL.md` before editing | Used semantic accessible names, visible-label inclusion, and touch-target checks in the rendered UX test and home fix. |

NOT DONE: T082 remains open pending SE-owned `/sessions` tab and marker fixes; coordinator TSC rerun remains pending integration. T080/T081 remain Phase D measurements.

DID: T082's UX-owned home label mismatch is fixed and committed; no SE-owned files or task checkbox changed.
EVIDENCE: Focused T082 test 2/2; new component/test ESLint and Prettier pass; `git diff --check` clean.
FAILED: TSC exited 1 on stale UX base `07521319c` with duplicate-key TS1117 at `src/lib/i18n.tsx:6746-6747`; coordinator current base contains LG cleanup `ffa6d0dad` and needs its own rerun.
BLOCKED: SE-owned `/sessions` tab children/44 px targets and `/sessions/map` marker names remain requested.
NEXT: Coordinator integrates and reruns TSC; SE handles the owned accessibility requests.
self-score: 8/10
