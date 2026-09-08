# Wave 1 UX browser QA

Date: 2026-09-08
Target: `https://ilwirsports.app`
Mode: anonymous, read-only Chromium navigation only
Viewport matrix: 320x800, 375x812, 430x900, 1440x1000

## Deployment identity

`GET https://ilwirsports.app/version.json` returned HTTP 200:

```json
{ "build": "bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e", "branch": "__orphan__" }
```

This is the live build tested here. The current branch is `6281e232eb93734247034b8d40fa5ce752b18ace`; it is not the deployed build. The live version endpoint is newer evidence than stale spec notes that still say the deployed SHA is unknown.

## Coverage

The owned Playwright spec walks `/store`, `/product/ilwir-obsidian-energy`, `/cart`, `/checkout`, `/membership`, `/compete`, `/clubs`, `/sessions`, `/admin`, and `/login` at every requested viewport. It captures a screenshot and a JSON DOM measurement attachment for every route and size.

No add-to-cart, buy, membership, join, club creation, session hosting, admin sign-in, payment, or publish action was executed.

## Observed contracts

| Surface    | Live observation                                                                                             | Evidence boundary                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Store      | HTTP 200; `The House Store`; real `/product/ilwir-obsidian-energy` link; `MYR 79` price; `Shop the Drop` CTA | Route-level public proof only. No cart mutation.                                                          |
| PDP        | HTTP 200; `ILWIR Obsidian Energy`; `MYR 79.00`; `Buy now` and `View cart` CTAs                               | CTA presence only. No selection or purchase.                                                              |
| Cart       | HTTP 200; signed-out `Your bag` empty state; `Browse the store`; enabled `Back`                              | Background 401 is expected for anonymous cart data and is recorded, not treated as a successful checkout. |
| Checkout   | HTTP 200; signed-out gate says `Sign in to complete checkout`; link is `/login?redirect=%2Fcheckout`         | No login submission and no payment.                                                                       |
| Membership | HTTP 200; monthly/yearly controls and ILWIR+, Pro, Elite CTAs render                                         | Billing toggle and subscribe actions were not activated.                                                  |
| Compete    | HTTP 200; public hub, live/open league headings, and `/sessions` rated-session CTA render                    | No league join or competition creation.                                                                   |
| Clubs      | HTTP 200; honest `No open chapters here yet` state and `/clubs/new` Found CTA render                         | No club creation or join. Anonymous background 401 is recorded.                                           |
| Sessions   | HTTP 200; honest empty state, `Host a session` link, and Filters control render                              | No session creation, join, RSVP, or attendance action.                                                    |
| Admin      | `/admin` resolves to `/admin/login`; staff-only heading, email/password fields, and Sign in CTA render       | No credentials entered. No admin tab proof.                                                               |
| Login      | HTTP 200; Welcome back heading and email/password fields render                                              | No credentials entered.                                                                                   |

## Defects surfaced by the probe

1. `/compete` has horizontal overflow at the mobile edge in the current live DOM. At 375px the measured document width is 381px. The assertion is intentionally red so this does not become a visual pass by screenshot alone.
2. Several content routes expose more than one visible `<main>` landmark in the current live DOM. The probe records this on Store, PDP, Compete, Clubs, and Sessions. The `nav[aria-label="Primary"]` landmark itself is not duplicated. This is a semantic landmark defect, not proof of a duplicate data record.
3. Anonymous background requests return 401 on some gated reads, especially cart and compete/club surfaces. The visible UI reaches an honest restricted or empty state; the probe records these responses separately from document failures. A 401 is not checkout or RLS proof.

## Spec 001-011 truth map

This is a targeted classification of remaining or still-runtime-gated work. No task checkbox was edited.

| Spec                               | Classification                          | Current evidence and remaining boundary                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 001 Connected competition platform | LIVE-GATED                              | T153, T154, and T165 remain owner/device/migration work; T170-T171 explicitly require the missing real browser club-creation and mobile/state packet. Source: `specs/001-connected-competition-platform/tasks.md:288-289,379,422-423`. The live public compete/clubs/sessions pages prove route reachability only.                                                                                                                    |
| 002 Club chat                      | ACTUALLY-MISSING plus LIVE-GATED        | C-01 through C-04 describe unresolved schema-state, hardcoded `unshipped`, RLS, and task-state gaps; C-05 is owner migration and live member proof. Source: `specs/002-club-chat/tasks.md:136-141`. No public route in this wave opens a club-chat room.                                                                                                                                                                              |
| 003 Competition operations         | LIVE-GATED                              | The two remaining rows are owner-gated sandbox/device checks and an owner SQL apply. Source: `specs/003-competition-operations/tasks.md:178,210`. No mutation was attempted.                                                                                                                                                                                                                                                          |
| 004 Experience expansion           | ACTUALLY-MISSING                        | 97 task rows remain unchecked. The unchecked list includes removal of misleading club-chat UI and missing `/teams` and `/teams/:id` surfaces, plus mobile proof. Source: `specs/004-ilwir-experience-expansion/tasks.md:86,98,200-201,276`. Public membership and compete rendering does not close those gaps.                                                                                                                        |
| 005 MCP staff operations           | LIVE-GATED                              | Remaining rows require live database function and role queries; no service credentials or production SQL were used. Source: `specs/005-mcp-staff-operations/tasks.md:203,206,208`.                                                                                                                                                                                                                                                    |
| 006 Store commerce operations      | LIVE-GATED                              | Store/PDP/cart/checkout route contracts are proven at the UI boundary, but S-C01-S-C03, S-C02a-f, S-X02, and the order-status runtime chain still require sandbox/provider/database effects. Source: `specs/006-store-commerce-operations/tasks.md:25,46,100-108,148`. This wave is not checkout proof.                                                                                                                               |
| 007 Launch readiness               | IMPLEMENTED-PROOF-STALE plus LIVE-GATED | T004, T031, T037, and T038 still require a frozen published SHA and re-probes. Source: `specs/007-launch-readiness-programme/tasks.md:77,137,143-144`. The live version endpoint now supplies a real SHA, but that does not re-stamp the old evidence automatically.                                                                                                                                                                  |
| 008 Club and competition journey   | IMPLEMENTED-PROOF-STALE                 | The task file has no unchecked rows, but its plan still says the deployed SHA is unknown and calls T016 the blocker; the task text records an older main SHA. Source: `specs/008-club-competition-journey/plan.md:18-24,76,83`; `specs/008-club-competition-journey/tasks.md:53,62`. Fresh live `/compete` evidence and `/version.json` supersede the stale identity note, but do not prove authenticated first-time-member journeys. |
| 009 Admin operating surface        | LIVE-GATED                              | T012-T021 and T031/T037/T038 remain pending, including 375px operability, contrast, navigation grouping, purpose statements, and frozen-SHA re-probes. Source: `specs/009-admin-operating-surface/tasks.md:92-110,161,191,193`. This wave proves only the unauthenticated admin gate.                                                                                                                                                 |
| 010 AdSense monetisation           | LIVE-GATED                              | T018 is owner-only review submission/status; no account action was attempted. Source: `specs/010-adsense-monetisation/tasks.md:46`. The public route walk is not an AdSense approval or serving proof.                                                                                                                                                                                                                                |
| 011 Store cutover                  | LIVE-GATED                              | T008, T011, T017, T032-T035 remain money-path, sandbox, runbook, payment-mode, and owner-live actions. Source: `specs/011-store-cutover/tasks.md:23,26,35,63-66`. The live Store/PDP prices are route-level observations only.                                                                                                                                                                                                        |

### Superseded or stale claims

- Spec 001 baseline SHA/check-in rows are not current deployment identity; the live endpoint is `bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e`.
- Spec 008's `version.json` unknown-SHA note is superseded by the observed HTTP 200 response above, but its authenticated journey proof is still unproven.
- Historical claims that the public Store has zero products are stale for this live probe: anonymous Chromium rendered the real PDP link and prices on the deployed SHA. This does not prove stock, checkout, payment, or persistence.

## Artifacts and verdict

- Test: `e2e/wave1-ux-surfaces.spec.ts`
- Screenshots: Playwright `testInfo.outputPath` attachments under the run's `screenshots/` directory.
- Measurements: `wave1-ux-measurements` and `wave1-ux-navigation` JSON attachments.
- Verdict: `DO NOT SHIP` for the observed live UI until the `/compete` 375px overflow and multiple visible main-landmark defects are triaged. Route-level CTA and price assertions are otherwise grounded in the live anonymous render.

## Not proven

- No local configured server was available with real data; local empty or mocked screenshots were not substituted.
- No authenticated member, club owner, host, staff, or admin journey.
- No join, create, RSVP, attendance, cart mutation, checkout, HitPay sandbox, webhook, refund, email, push, migration, RLS, or persistence proof.
- No production repair was made. This worker owns only the new wave1 Playwright spec and this report.
