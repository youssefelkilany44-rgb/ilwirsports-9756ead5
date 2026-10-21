# Lane UX: status (only this lane writes here)

status: in progress (1 of 5 closed; 3 blocked on measurement, 1 needs a dependency decision)
tasks: 1/5 (T083)
last_commit: T083 commit (phase-e/ux)
focused_tests: PASS — 022-ux-consent-and-mosque 6/6; tsc --noEmit clean.

## Closed

| Task | What changed |
|---|---|
| T083 | The MCP consent route no longer throws `Missing authorization_id` from `beforeLoad`; the loader returns `{__missing}` and one `ConsentFailure` panel serves both a dead link and a real loader error. Pinned `nearest_mosque_retry`'s required `attempt` prop (registry declares it, emitter sends it). |

## NOT DONE — and why (not an excuse, a measurement problem)

| Task | Why |
|---|---|
| T080 `/leagues` CLS 0.222 → < 0.1 | CLS is a **browser measurement**. The list already reserves height (`PremiumSkeleton className="h-[88px]"`, 4 rows) and the card is fixed-height, so the obvious cause is handled. Proving < 0.1 needs `scripts/qa` + a published SHA = Phase D. Changing layout blind would be a guess, and a guess that ships is worse than a measured fix. |
| T081 `/` LCP 2.67 s → < 2.5 s | Same: LCP is measured on the deployed build. There is no `src/routes/index.tsx` — the home route is elsewhere, and moving/adding a preload without measuring risks a regression on a page I cannot see rendered. |
| T082 a11y (aria-required-children, named map markers, 44 px targets, label-content-name, heading order) | The task names `axe-core`, and `axe-core` is **not a dependency** (only `@axe-core/playwright`, which needs a browser). The rules forbid adding a dependency, so an axe run is not available in Phase B. Four of the five items are measurable only in the DOM. |
| T084 self-audit | Done as part of this file (no TODO in the touched file, one shared failure panel, no duplicated copy). |

## What would unblock T080/T081/T082 in one pass

1. Owner approval to add `axe-core` + `vitest-axe` as **devDependencies** (then T082 is a real
   render test, not a source grep).
2. A published SHA so `/leagues` CLS and `/` LCP can be measured before and after (Phase D).
Both are decisions for the owner / Phase C, not for this lane.

## REQUESTS to other lanes

- none

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: performance is not tiered — a slow page is slow for everyone. The defensible tier hook is
  **data saver**: Elite/Pro get a lower-resolution hero and no autoplay video on mobile data, Free/Plus get the
  full asset. Proposal only, nothing built.

## Blockers

- `axe-core` absent (dependency addition forbidden in Phase B).
- CLS/LCP are Phase D measurements on a published SHA.
