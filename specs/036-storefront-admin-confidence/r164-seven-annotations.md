# Spec036 R164 — seven new production annotations

## Specify / clarify
Source baseline `976e0dcbf380646e3716fab390963120ec4e4c10` is an ancestor of working HEAD `3f865bf6faa9229ccf167af09422a816fd88455b`. Preserve subsequent merged work and R162/R163. Code only; no publication, customer writes, moderation, reward/vote changes, bucket changes or paid calls.

| Ticket | Requirement | Verification |
|---|---|---|
| R164-1 | Sign at most 12 safe public-session/public-album media paths in private storage | mocked storage privacy gates |
| R164-2 | Own authenticated pending status/stars; public approved consented feedback and public profiles only | owner scope / profile privacy tests |
| R164-3 | Authenticated ledger-derived player XP, anonymous private identities, exact aggregate | aggregation tests |
| R164-4 | MVP winner XP uses actual ledger, not 25/120 constants; retain automated 48-hour vote | ledger source tests / read-only trigger inspection |
| R164-5 | Native controlled video, media loading/error/retry; upload validation/errors | media interaction tests |
| R164-6 | Review/gallery changes invalidate reads; focus and polling fallback, no pending leaks | subscription cleanup tests |
| R164-7 | Allowlisted historical slug redirect before owner row update; 160-character full-title future slugs | alias/slug tests |

## Plan
Use shared privacy-safe projections, existing server functions and recap/article components. Sign media after checking session and album visibility; never use stored public object URLs. Query own review through authenticated RLS and explicit reviewer filter. Keep public SSR reviews while refreshing approved projections. Aggregate XP internally by actual actor IDs but return no IDs. Read MVP ledger without changing settlement. Resolve published article aliases before redirecting to the canonical slug.

## Tasks
- [ ] Media signing and shared video/retry surface; browser upload validation.
- [ ] Owner review status, safe public profile projections, realtime/focus/polling.
- [ ] Ledger player identities and authoritative MVP award display.
- [ ] Historical slug resolver and future title slug budgets.
- [ ] Focused tests, TypeScript, convergence and handoff evidence.

## Analyze
No migration is needed. Existing review RLS permits own rows and consented visible rows. Public readers still require explicit public session checks. Live `xp_on_mvp` awards 120 (`mvp/match`) when `sessions.mvp_user_id` changes; `settle_session_mvp_atomic` updates that column, while app code may additionally award 25 (`mvp_award/mvp_win`) after proof. This is a potential double-credit path: report it, do not alter award writes in this scope. Existing verified-only aggregate-rating rule remains unchanged. Target article slug must not be changed until alias code is deployed and verified separately.

## Converge
Pending focused tests and source review; live release remains owner-gated.