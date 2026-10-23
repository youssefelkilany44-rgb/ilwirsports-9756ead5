# Lane UX: status (only this lane writes here)

status: converged
tasks: 5/5 (T080, T081, T082, T083, T084)
last_commit: integrated UX T080 (`caca505d1`), T081 (`1d4b34bb2`), T082 (`d0779e3fc` + D11-F3..F6 closure), T083, T084
focused_tests: PASS — `022-ux-a11y.test.tsx` 11/11; `022-ux-home-lcp.test.ts` 6/6; `022-ux-leagues-cls.test.tsx` 6/6; `022-ux-map-a11y.test.tsx` 8/8; `022-ux-consent-and-mosque.test.ts` 6/6 (37/37 total). TSC: PASS (exit 0).

## Closed

| Task | What changed |
|---|---|
| T080 | Reserved `/leagues` card and skeleton dimensions (`LEAGUE_CARD_MIN_H`, matching 122 px card geometry) in `src/routes/leagues.index.tsx`; pinned by `022-ux-leagues-cls.test.tsx` (6/6). Browser CLS < 0.1 numeric verification runs in Phase D on a published SHA. |
| T081 | Moved the `/` hero `<h1>` outside `AboveFoldReveal` (`opacity: 0` load-delay gate) in `src/routes/_tabs.index.tsx` and preloaded the font stylesheet in `src/routes/__root.tsx`; pinned by `022-ux-home-lcp.test.ts` (6/6). Browser LCP < 2.5 s numeric verification runs in Phase D on a published SHA. |
| T082 | Fixed D11-F3..F6 across home and session surfaces: `SessionChips` `role="list"` / `role="listitem"`, `/sessions` Mine sub-tab `min-h-[44px]` touch targets (`src/routes/_tabs.sessions.tsx`), named 48×48 mosque markers and `pulseIconHTML` `role="img"` + `aria-label` (`src/components/sessions/PremiumSessionMap.tsx`), named 44×48 discovery-map session and cluster markers (`src/routes/sessions.map.tsx`), `VenueMapPicker` non-nested interactive `li[role="option"]`, `GlobalProofTiles` content-derived accessible names across all 7 locales, `RegionPicker` visible-prefix `aria-label`, `PremiumSessionCard` visible-CTA-derived `aria-label`, `HomeDiscoveryActions` `/discover` visible-label inclusion, and `HomeCompeteCard` `h3` → `h2` heading order. Pinned by `022-ux-a11y.test.tsx` (11/11) and `022-ux-map-a11y.test.tsx` (8/8). |
| T083 | The MCP consent route no longer throws `Missing authorization_id` from `beforeLoad`; the loader returns `{__missing}` and one `ConsentFailure` panel serves both a dead link and a real loader error. Pinned `nearest_mosque_retry`'s required `attempt` prop (`022-ux-consent-and-mosque.test.ts` 6/6). |
| T084 | Self-audit complete: no TODO/FIXME in touched UX files, one shared consent failure panel, no duplicated copy, all 5 UX test suites (37/37) and TypeScript pass. |

## REQUESTS to other lanes

- none (SE `/sessions` sub-tab 44 px and `sessions.map.tsx` marker names integrated and verified).

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: accessibility stays equal for every member; 44 px controls and labels that match visible text apply across all tiers. Proposal only, no tier perk built.
- TIER PERK IDEA: performance is not tiered — a slow page is slow for everyone. The defensible tier hook is **data saver**: Elite/Pro get a lower-resolution hero and no autoplay video on mobile data, Free/Plus get the full asset. Proposal only, nothing built.

## Blockers

- Numeric CLS/LCP and live browser target-size spacing remain Phase D measurements on a published SHA (recorded and pinned by `022-ux-a11y.test.tsx`).

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| `accessibility` | Loaded `C:\Users\joo\.claude\skills\accessibility\SKILL.md` before editing | Applied WCAG 2.2 AA target-size (≥44 px), `label-content-name-mismatch` (2.5.3), `aria-required-children`, named map markers, and heading order across home and session components. |
| `web-perf` | Applied CLS reservation patterns for T080 | Reserved exact 122 px card and skeleton heights on `/leagues`. |
| `frontend-lighthouse` | Applied LCP critical-path rules for T081 | Ungated hero `<h1>` from `AboveFoldReveal` and preloaded font stylesheet. |

DID: Closed T080, T081, T082, T083, and T084 with code + rendered/source tests.
EVIDENCE: `LOCAL_TESTED` — 37/37 tests pass across all 5 `022-ux-*.test.*` suites.
FAILED: None.
BLOCKED: None for Phase B (live numeric CLS/LCP measurements are Phase D).
NOT DONE: Phase D live browser Lighthouse/axe run on published SHA; no push or build.
NEXT: Wait for remaining Phase B lanes (`MCP`, `RV`, `AD`, `SM`, `REC`, `RF`).
self-score: 9.5/10
