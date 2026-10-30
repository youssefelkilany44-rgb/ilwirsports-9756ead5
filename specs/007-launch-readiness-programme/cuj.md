# Critical User Journeys — the repository's named list (T071 / FR-039)

**Source of truth:** `spec.md` §9.2. This file is the repository's named journey list. Nothing is
added to or removed from it without the owner (spec §9.2). Each row names its indicator, its owning
spec, and the route files it traverses, so the list can be checked against the real route tree by
`src/test/cuj-journey-list.test.ts`.

**Proof rule (spec §9.2):** a CUJ is proven only by opening the real product as a real user, signed
out and signed in where both are reachable, at 375px and desktop. A unit test, a mocked client or a
source read is never proof of a CUJ. Each evidence record names the **deployed SHA** it was observed
against (`specs/007-launch-readiness-programme/evidence/baseline.md` records the SHA at last check).

| CUJ | Journey (as the user experiences it) | Indicator | Owning spec | Route files traversed | Evidence file |
|---|---|---|---|---|---|
| CUJ-1 Arrive and belong | A first-time visitor lands, understands ILWIR, signs up, and reaches a personalised home | Sign-up completes and home renders personalised content, no dead end | 007 | `login.tsx`, `onboarding.tsx`, `_tabs.index.tsx` | `evidence/cuj-1-arrive.md` |
| CUJ-2 Play | A member finds a session, RSVPs, and it appears in their upcoming list | RSVP persists across reload and appears in both surfaces | 004 | `_tabs.sessions.tsx`, `sessions.new.tsx` | `evidence/cuj-2-play.md` |
| CUJ-3 Pay to compete | A member pays a competition entry and is registered | Payment reaches `paid`, registration exists, customer is notified | 003 | `tournaments.$tournamentId_.register.tsx`, `checkout.tsx`, `checkout.success.tsx` | `evidence/cuj-3-pay-entry.md` |
| CUJ-4 Organise | An organiser creates a competition, publishes it, and players can see and enter it | Published competition is visible and enterable by a second account | 003 | `compete.tsx`, `tournaments.new.tsx`, `tournaments.index.tsx` | `evidence/cuj-4-organise.md` |
| CUJ-5 Belong to a club | A member finds a club, joins it, sees what it is doing next, and takes part | Join persists; club home answers "what can I do here" without a settings page | 008 | `_tabs.clubs.tsx`, `clubs.$clubId.tsx`, `clubs.new.tsx` | `evidence/cuj-5-club.md` |
| CUJ-6 Buy | A guest or member completes a store purchase and receives confirmation | Order reaches `paid`, stock reserved, confirmation delivered | 006 | `_tabs.store.tsx`, `checkout.guest.tsx`, `checkout.success.tsx` | `evidence/cuj-6-buy.md` |
| CUJ-7 Fulfil | An admin moves an order paid → packed → shipped → delivered and the customer is told | Each transition writes `store_audit_log` and notifies the customer | 006 | `admin.store.tsx`, `admin.store.products.tsx`, `admin.store.audit.tsx` | `evidence/cuj-7-fulfil.md` |
| CUJ-8 Worship | A user opens Deen and gets correct prayer times for their location | Times match e-Solat for the resolved zone; never paywalled | 004 | `_tabs.deen.tsx` | `evidence/cuj-8-deen.md` |

## Gaps (T072 / FR-039)

Recorded by mapping each CUJ to the tasks that prove it. A CUJ with no owning task is a gap.

- CUJ-1 → T073 (done, evidence `cuj-1-arrive.md`), owned by 007.
- CUJ-2 → **no task in spec 007 proves it.** Owned by spec 004; the RSVP path is covered by T074 here (`[ ]`).
- CUJ-3 → T075 (`[ ]`, HitPay sandbox only).
- CUJ-4 → T076 (`[ ]`, needs a second account).
- CUJ-5 → T077 (`[ ]`); depends on spec 008 Phase 2. Stops where the journey stops today.
- CUJ-6 → T078 (done, evidence `cuj-6-buy.md`).
- CUJ-7 → T079 (`[ ]`).
- CUJ-8 → T080 (`[ ]`).
