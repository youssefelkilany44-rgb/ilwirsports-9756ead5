# Feature Specification: Trust, Admin Authority & MCP Store Closure (consolidated v2)

**Feature Branch**: `021-trust-admin-mcp-closure` (spec folder only; working branch stays `fix/017-launch-blockers`, do not switch)
**Created**: 2026-10-16 · **Consolidated**: 2026-10-17 · **Status**: Phase A — specified, clarified, planned
**Live baseline**: `e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe` (HEAD = origin/main). Live identity comes from `x-deployment-id`; `/version.json` is stale.

**Input**:
- 12 researched BRD/PRDs (`prds-v2/01…12`), each paired with a PIP (`pips/01…12`)
- Owner ledgers: `OWNER_REQUEST_LEDGER.md` A–K and `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md` REQ-*
- The spec 020 frozen ledger (`specs/020-release-journey-closure/open-ledger.json`, 204 rows)
- Phase D5 findings PHD5-001…007
- Research R1/R2

**Supersedes**: `_superseded-2026-10-16/spec.md` (v1, 39 FRs). FR-001…FR-039 keep their IDs. FR-032 is **corrected**, and FR-040…FR-047 are added.

## Knowledge base map

| # | Area | PRD (BRD) | PIP | PRD FRs | 021 build / verify / regression | Deferred |
|---|---|---|---|---|---|---|
| 01 | Auth / Profile / Onboarding / i18n | prds-v2/01-auth-profile-i18n.md | pips/01-auth-profile-i18n.md | 14 | 5 / 1 / 1 | 7 |
| 02 | Home & public discovery | prds-v2/02-home-discovery.md | pips/02-home-discovery.md | 16 | 10 / 0 / 1 | 5 |
| 03 | Sessions | prds-v2/03-sessions.md | pips/03-sessions.md | 13 | 5 / 6 / 0 | 2 |
| 04 | Clubs | prds-v2/04-clubs.md | pips/04-clubs.md | 13 | 0 / 10 / 0 | 3 |
| 05 | Flex League | prds-v2/05-flex-league.md | pips/05-flex-league.md | 14 | 0 / 11 / 0 | 3 |
| 06 | Team League & Tournaments | prds-v2/06-team-league-tournaments.md | pips/06-team-league-tournaments.md | 16 | 0 / 14 / 0 | 2 |
| 07 | Store buyer | prds-v2/07-store-buyer.md | pips/07-store-buyer.md | 13 | 3 / 0 / 2 | 8 |
| 08 | Store staff + MCP connector | prds-v2/08-store-staff-mcp.md | pips/08-store-staff-mcp.md | 17 | 15 / 0 / 0 | 2 |
| 09 | Membership & boosts | prds-v2/09-membership-boosts.md | pips/09-membership-boosts.md | 14 | 9 / 0 / 1 | 4 |
| 10 | Admin | prds-v2/10-admin.md | pips/10-admin.md | 14 | 12 / 0 / 0 | 2 |
| 11 | Chats / Notifications / Email / Push / Ask | prds-v2/11-chats-notifications.md | pips/11-chats-notifications.md | 16 | 2 / 0 / 1 | 13 |
| 12 | Deen | prds-v2/12-deen.md | pips/12-deen.md | 14 | 1 / 0 / 3 | 10 |
| | **Total** | 12 | 12 | **174** | **62 / 42 / 9 = 113** | **61** |

Machine indexes:
- `research/_fr-index.json`: 174 PRD FRs
- `research/_pip-items.json`: 201 PIP work items (141 in 021 = 74 build + 67 verify/plan; 60 deferred)
- `research/_trace.json` and `traceability.md`: ledger coverage

## Clarifications

### Session 2026-10-17 (answered from repository/live evidence — no owner question needed)

- Q: Are HitPay plan IDs required for paid tiers? → A: No. `src/lib/membership-billing.functions.ts:9-12` creates an ad-hoc recurring subscription when `hitpay_plan_*_id` is NULL. v1 FR-032 ("NULL plan ID ⇒ fail closed") was wrong and is corrected (MEM-FR-02/03; R1 C2).
- Q: What are the current membership prices? → A: The last evidence is RM12 / RM29 / RM59 per month and RM120 / 290 / 590 per year, from `supabase/migrations/20260614203132_…sql:92-94` and the D5 service-role read (HANDOFF 2026-10-16). RM19.90/49.90/99.90 is stale (R1 C1). Re-verify the runtime value before any price claim.
- Q: Does "open session" include sessions that already started and are live? → A: Only if `start_at ≥ asOf`. The predicate is: public AND status ∈ {scheduled, live} AND `start_at ≥ asOf`, with the same `asOf` for Home and /play. Including sessions that started earlier would be a new owner decision.
- Q: Are the different competition and Store tier discounts a bug (R1 C15)? → A: No. They are separate products: competition Pro 10%/Elite 25% and Store Pro 5%/Elite 10% (`src/lib/competition-pricing.ts:25-31`). They are not harmonised in 021.
- Q: Should Barakah Fund return as "Coming soon"? → A: No. It was removed from `PerkKey` on 2026-09-06 (`src/lib/membership-perks.ts:195`), because a pledge labelled "Coming soon" is still a pledge. It stays absent.
- Q: Is PHD5-003 fixed? → A: No. It reproduced live on 8/8 ar/ur probes on `2ca85e8e7`. The root cause is the module singleton at `src/lib/i18n.tsx:6923`, so the fix is a per-request provider.
- Q: Which Spec Kit version governs? → A: Project integration 1.1.2 (`.specify/init-options.json`). Upstream latest is v1.2.1 (2026-10-16). It rejects empty plan templates (#4962), fixes PowerShell literal paths (#4956) and deprecates core `taskstoissues` (v1.1.3, #4879). None of these changes the Phase A chain. Upgrade after Phase C. The `specify` CLI on PATH reports 0.16.4 and is stale (plan risk R9).
- Q: Several PRDs propose the same follow-up numbers ("023/024/025"). → A: Those inline numbers are provisional. The Deferred register below uses names only, and numbers are assigned at the next `/speckit-specify`.

### Owner decisions (deferred; each has a safe default so Phase B is not blocked)

| ID | Decision | Safe default used by 021 | Source |
|---|---|---|---|
| OD-1 | Public "players" definition (test/orphan treatment) | Omit the players figure; show open sessions only | HOME-FR-03, OL L112 |
| OD-2 | Exact QA product IDs + hide/archive data operation | A code guard excludes them from every public reader; the owner runs the data fix | BUY-G1, C7 |
| OD-3 | Apply the has_role superset + audit/journey/safe-delete migrations | Migration files are written in Phase B; the owner applies them after C (lock_timeout ≤ 8s) | ADM-G1/G5, MCP-GATE-3 |
| OD-4 | Keep anon EXECUTE on `has_role` | Grants are preserved unchanged | ADM-G2, OL L066 |
| OD-5 | Remove the cross-user prayer aggregate (`src/lib/leaderboards.functions.ts:313-340`) now or in the Deen follow-up | Left out of 021 and recorded as a privacy blocker; privacy PASS withheld | DEEN-FR-11 |
| OD-6 | An exact beyond-radius count may need a new read RPC | Show the count only when it is exactly known; otherwise "More sessions beyond this radius" with no number | SES-FR-03 |
| OD-7 | Journey source timestamps where history is not retained | Show the snapshot as "time unknown"; never synthesise history | ADM-G4 |
| OD-8 | Approved QA storageState/fixtures and a Pro account for Phase D | Scenario D BLOCKED; signed-in lanes BLOCKED until supplied | MEM-G3, HANDOFF 10-16 |
| OD-9 | Sporting/commercial policy (no-show, forfeit, playoffs, fees, Honours-as-XP) | Unchanged; verification only | TLG-FR-16, FLX-FR-08 |
| OD-10 | `.env` is tracked in git (`git ls-files .env`, publishable keys only) despite `.gitignore:47` | Keep tracked; the CI secret scan (FR-034) blocks non-public keys; untracking is the owner's call because Lovable builds may read it | HANDOFF 2026-10-16 |

## User Scenarios & Testing *(mandatory)*

### User Story 1 — A public visitor sees an honest, localized app (Priority: P1)

A guest in any of the 7 locales (including RTL ar/ur) opens Home, /play, /sessions or /store. They should get:
- first HTML already in their language and direction
- figures that are true and come from one definition
- no failed-ad frame, no test product, and no assumed city

**Why P1**: PHD5-003 blocks RTL markets, and false counts damage trust (Constitution V, XV).

**Independent test**: Request each route under each locale cookie and check that:
- SSR text matches client text (zero #418)
- Home and /play counts are equal for the same `asOf`
- no failed-ad frame and no QA product appears in any public reader

1. **Given** cookie `ilwir_locale=ar`, **When** `/` is server-rendered, **Then** `<html lang="ar" dir="rtl">` is set, the visible h1 is Arabic, and hydration raises no #418.
2. **Given** 50 concurrent mixed-locale requests, **When** they are rendered, **Then** no response carries another request's locale.
3. **Given** an ad slot that errors or goes unfilled, **When** a non-staff user views it, **Then** the slot has zero height and no label.
4. **Given** a radius filter that returns 0 sessions, **When** results settle, **Then** "Widen radius" and "Show all" are offered, along with an honest beyond-radius statement.

### User Story 2 — A super_admin is an admin everywhere; scoped roles are not (Priority: P1)

**Independent test**: A super_admin-only account passes every admin gate: SQL, server functions, UI and recipients. A store_manager, tournament_manager or moderator is denied on every admin-only surface.

1. **Given** a user holding only `super_admin`, **When** an admin RLS policy or RPC calls the admin check, **Then** it returns true, with signature, security mode, search_path and grants unchanged.
2. **Given** an admin alert, **When** recipients resolve, **Then** each admin/super_admin user receives it exactly once.

### User Story 3 — Admin numbers and lists are complete (Priority: P1)

**Independent test**: Seed more rows than any former cap (>5000). Every KPI must equal an independent exact count, and every list must show "showing X–Y of Z" with an exact Z.

### User Story 4 — KPI cards never lie after an auth lapse or error (Priority: P2)

**Independent test**: Force each of these states: auth-expired, error, empty, loading and offline. Each one must produce a distinct card state, and none may show a false 0.

### User Story 5 — An admin sees one user's whole journey (Priority: P2)

**Independent test**: Seed a user with events across every source. Then check that:
- the journey lists the events in time order
- cursor paging past any per-source size yields no gaps and no duplicates
- each read is audited, and a denied attempt is audited separately
- no contact fields appear

### User Story 6 — Store staff run the whole catalogue from the AI connector (Priority: P1)

**Independent test**: Every catalogue operation the admin UI offers (G1–G10) can be done through MCP with preview → confirm. Check that:
- preview writes nothing
- confirm re-checks authority and the current diff
- every changed mutation writes exactly one durable audit row
- a retry or no-op writes none

### User Story 7 — Membership pages are truthful (Scenarios B–E) (Priority: P2)

**Independent test**:
- Every unbuilt perk shows "Coming soon", and Barakah/charity is absent from both copy and metadata.
- An unknown tier is never shown as Free.
- A paid tier proceeds on any valid recurring rail. It fails closed only when no valid rail exists.
- A boost shows as active only after authoritative payment.
- The Phase D prompt maps scenarios B, C and E to real QA identities, with D marked BLOCKED.

### User Story 8 — Release hygiene cannot silently regress (Priority: P2)

**Independent test**: CI on main must fail on each of three test commits: a secret in `.env`, a stripped A-B-A marker, and a stripped sanitizer marker. `/version.json` must record a real branch on a detached checkout.

### User Story 9 — Worship stays private and ad-free (Priority: P1)

**Independent test**: Use `_tabs.deen`, `settings.barakah` and the Deen components. Expect zero analytics events of any kind, including global page-view, and zero ad-script or pixel requests.

### User Story 10 — Core sports flows keep their guarantees (Priority: P2, verification only)

Characterization tests prove the authority, privacy and state honesty of Sessions, Clubs, Flex League and Team League/Tournaments.

**Independent test**: Each verification FR has a recorded result of pass, fail-with-defect or blocked-with-reason. Failures are logged against the named deferred follow-up and are **not repaired in 021**.

### Edge Cases

Each PRD's §13 lists its own edge cases (at least 10 per area across 12 areas). The cross-cutting cases binding this release are:

- **Locale**:
  - A mid-session locale switch, or a route-vs-cookie conflict, follows FR-040 precedence.
  - An invalid cookie falls back to a supported locale with no error.
- **Counts**: A failed count query shows "unknown", never 0. A snapshot past its TTL is labelled stale.
- **Delete vs order race**: An order is created on any variant (including when a product has more than 1000 variants) while the product is being deleted. The order wins, and the delete refuses with `has_orders`, under every interleaving.
- **Confirm timing**:
  - A confirm retried with the same diff is idempotent: no second audit.
  - A confirm after the product changed is refused as stale.
  - A role revoked between preview and confirm is denied at confirm.
- **Journey**:
  - Equal timestamps across sources are ordered by the tiebreaker `(occurred_at, source, id)`.
  - A deleted user shows a "deleted account" state without PII.
  - A super_admin demoted mid-session is denied on their next server call.
- **Ads**: An ad blocker collapses the slot. Staff using `?adDebug=1` see a badge only.
- **Membership**:
  - A failed tier read shows "unknown".
  - A delayed webhook leaves the boost "pending", never "active".
  - A repeated same-tier checkout is non-destructive.

## Requirements *(mandatory)*

Each FR names its PRD sources (⇐). Acceptance is the Given/When/Then row in the cited PRD §10. `traceability.md` maps FR → PRD FR → PIP item → task → ledger.

### Functional Requirements

**Public trust & locale (lane PUB)**
- **FR-001** [PHD5-003, Critical]: Create locale state per server request and per client app instance. No module-level store may hold a request's locale, and no singleton compatibility shim may remain. ⇐ AUTH-FR-01, AUTH-FR-03
- **FR-002** [PHD5-003, High]: Server HTML MUST carry the request locale in `lang`, `dir` and every visible string on first paint, for all 7 locales and every root-shell state. ⇐ AUTH-FR-02, AUTH-FR-13, HOME-FR-16
- **FR-003** [COUNTERS, High]: Home and /play MUST compute "open sessions" from one predicate through one snapshot path. The predicate is: public AND status ∈ {scheduled, live} AND start ≥ the same `asOf`. ⇐ HOME-FR-01, HOME-FR-02
- **FR-004** [COUNTERS, Medium]: Public counts MUST distinguish zero, unknown, error and stale. The players figure stays omitted until OD-1 is decided. ⇐ HOME-FR-03
- **FR-005** [COUNTERS, Medium]: No surface may hardcode a city. Use the actual or selected city, or neutral copy. Admin business-time labels name the timezone neutrally. ⇐ HOME-FR-04, ADM-FR-14
- **FR-006** [ADS, High]: Unfilled, errored, blocked, disabled and idle ad slots MUST collapse for non-staff. Staff in ad-debug may see a badge. ⇐ HOME-FR-05
- **FR-007** [QA-PRODUCTS, High]: QA/test products MUST NOT appear in any public reader: catalogue, PDP, reviews, search, sitemap, feeds or JSON-LD. ⇐ HOME-FR-06, BUY-FR-01
- **FR-008** [SESSIONS-EMPTY, Medium]: When a radius filter returns nothing, /sessions MUST:
  - offer "Widen radius" (the next listed radius)
  - offer "Show all" (removes distance only)
  - state a beyond-radius count only when it is exactly known (OD-6)
  - keep error, auth and loading states ahead of radius-empty

  ⇐ SES-FR-01..04, SES-FR-13, HOME-FR-07
- **FR-009** [D-055, Low]: Consent never blocks recovery (reset or bare callback), and a bare callback reaches login within 5 s. This is proven by test, with code changed only if the test fails. ⇐ AUTH-FR-05
- **FR-010** [PHD5-002, Low]: Each scoped public route (Home, /compete, /membership) renders exactly one h1. ⇐ HOME-FR-08, MEM-FR-14
- **FR-040** [AUTH, High]: Locale precedence is route → explicit choice cookie → profile → weighted Accept-Language → `en`, using supported locales only. Local return routes stay on the existing allow-list, and OAuth authority is not widened. ⇐ AUTH-FR-04, AUTH-FR-14, MSG-FR-16
- **FR-041** [PRIVACY, Critical]: Worship, private messaging and transactional routes MUST load no ad SDK, slot or pixel. The check runs before any loader. ⇐ HOME-FR-13, MSG-FR-15, DEEN-FR-03
- **FR-042** [PRIVACY, Critical]: Worship context emits no analytics of any kind: no global page events, no prompt events and no server writes. Public worship SEO stays generic. The cross-user aggregate is OD-5. ⇐ DEEN-FR-02, DEEN-FR-13, DEEN-FR-14
- **FR-043** [BRAND, High]: Public surfaces show no fabricated proof: no invented counts, testimonials, partners or "trusted by". ⇐ HOME-FR-15

**Admin authority & data (lane ADM)**
- **FR-011** [ADMIN-ROLE, Critical]: The database admin check MUST return true for `super_admin`. Other roles keep exact-match behaviour. Signature, security mode, search_path and net grants stay unchanged (OD-4). ⇐ ADM-FR-01
- **FR-012** [ADMIN-ROLE, Critical]: Every TS server/UI admin decision uses the canonical admin-authority helper, and an unknown role state stays unknown. Literal `includes("admin")` gates are removed. ⇐ ADM-FR-02
- **FR-013** [ADMIN-ROLE, High]: Every admin recipient path resolves to admin ∪ super_admin, de-duplicated per user. Scoped-staff recipients stay scoped. ⇐ ADM-FR-03, MSG-FR-07
- **FR-014** [ADMIN-ROLE, High]: Scoped roles (`store_manager`, `tournament_manager`, `moderator`) never gain admin authority. ⇐ ADM-FR-02
- **FR-015** [ADMIN-LIMITS, High]: KPIs/totals come from a filtered server aggregate, never a capped sample, and real-account/orphan classification is preserved. ⇐ ADM-FR-04, ADM-FR-10
- **FR-016** [ADMIN-LIMITS, High]: Lists page in stable order, with an exact matching total and a visible "showing X–Y of Z". ⇐ ADM-FR-05
- **FR-017** [ADMIN-DASH, Medium]: KPI cards distinguish loading, empty, error, auth-lapse, success and offline. ⇐ ADM-FR-06
- **FR-018** [ADMIN-JOURNEY, High]: Show one user's complete, source-labelled, time-ordered journey across:
  - profile/signup and onboarding
  - sessions (join, host, check-in, leave)
  - participant payments and store orders
  - club membership
  - support, reports and suspensions
  - membership changes
  - analytics page events

  Worship context is excluded (FR-042). ⇐ ADM-FR-07
- **FR-019** [ADMIN-JOURNEY, High]: The journey is admin-only. It pages by a global deterministic cursor `(occurred_at, source, id)` with no per-source lifetime cap. Authorized reads and denied attempts are audited separately. No contact fields are returned. ⇐ ADM-FR-08, ADM-FR-09

**MCP store closure (lane COM)**
- **FR-020** [G1]: Restore an archived product to a hidden, inactive draft. ⇐ MCP-FR-01
- **FR-021** [G2]: Delete only when no variant (active or archived) has any order history. The check is atomic at confirm and safe against concurrent orders. Otherwise refuse with `has_orders` and suggest archive. ⇐ MCP-FR-02
- **FR-022** [G3]: Accept typed, known draft fields only. Reject unknown and protected keys before any write. ⇐ MCP-FR-03
- **FR-023** [G4]: Set or clear the customer input schema using checkout's validation. ⇐ MCP-FR-04
- **FR-024** [G5]: Set or clear `publish_at` and `early_access_until`. A due scheduled publish must still pass readiness. ⇐ MCP-FR-05
- **FR-025** [G6]: Validate video (url, poster, aspect, size), spin frames (≤72) and primary media together. ⇐ MCP-FR-06
- **FR-026** [G7]: Variants are typed and owned. Clearing needs an explicit `clear` plus confirm, and ordered variants are never destroyed. ⇐ MCP-FR-07
- **FR-027** [G8]: Preview shows signed-upload metadata only and issues no capability. Confirm issues a short-lived private grant. Attach binds by stored path. ⇐ MCP-FR-08, MCP-FR-09
- **FR-028** [G9]: Validate capability fields against merged catalogue truth. ⇐ MCP-FR-10
- **FR-029** [G10]: Link and unlink packages under the same ownership and readiness rules as the admin UI. ⇐ MCP-FR-11
- **FR-030** [MCP-ALL, Critical]: Every new or changed store mutation MUST:
  - re-authorize staff before preview disclosure and before every side effect
  - default to preview
  - bind confirm to the current diff
  - commit exactly one durable audit per actual change (zero for a no-op or retry)
  - be registered and counted by the registry tests, including denied-side tests

  ⇐ MCP-FR-12..15, ADM-FR-12

**Commerce & membership truth (lane COM)**
- **FR-031** [SCEN-BE]: Every unbuilt perk shows "Coming soon" on every membership surface. The Barakah/charity pledge is absent from copy and metadata. The five host-ranking perks stay unbuilt until end-to-end proof. ⇐ MEM-FR-04, MEM-FR-05, MEM-FR-13
- **FR-032** [SCEN-BE, **corrected**]: A paid tier proceeds whenever a valid recurring rail is configured, plan-backed or ad hoc. It fails closed with an honest unavailable state only when no valid rail exists or a specific safety guard fails. NULL plan IDs alone are not a blocker. ⇐ MEM-FR-02, MEM-FR-03
- **FR-033** [SCEN-BE]: The Phase D prompt encodes Scenarios B, C and E with corrected assertions and real QA identities. Pro Scenario D is BLOCKED. ⇐ MEM-FR-11
- **FR-044** [PRICE]: Docs and copy cite the last evidenced prices: RM12/29/59 per month and RM120/290/590 per year. Re-verify the runtime value before any current-price claim, and never restore RM19.90/49.90/99.90. ⇐ MEM-FR-01
- **FR-045** [STATE]: An unresolved or errored membership read never renders as Free. A boost is "active" only after authoritative payment or grant; otherwise it is pending, delayed or error. ⇐ MEM-FR-06, MEM-FR-09
- **FR-046** [BUYER]: Store, PDP, cart and checkout keep distinct loading, empty, error, restricted, success and offline states. Copy stays correct for free, download and physical items. HitPay stays sandbox-only, and first paint uses the request locale. ⇐ BUY-FR-02, BUY-FR-10, BUY-FR-11, BUY-FR-12

**Verification of unchanged core sports flows (lane VER)**
- **FR-047** [VERIFY]: Characterization tests MUST prove the existing Session, Club, Flex and Team/Tournament guarantees without behaviour change. Covered guarantees: authority, privacy, QR trust, capacity/waitlist, results, standings and staff two-step. A failing test is recorded as a defect for the named deferred follow-up. ⇐ SES-FR-05..08, 11, 12; CLB-FR-01..07, 09, 10, 12; FLX-FR-01, 02, 04..07, 09..13; TLG-FR-01..14

**Hygiene (lane OPS)**
- **FR-034** [HYG, High]: CI fails when a non-public key is committed in `.env`. Allow-list: `*_PUBLISHABLE_KEY`, `*_URL`, `*_PROJECT_ID`, `VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN`. `.env` is already listed in `.gitignore:47` but is still tracked; whether to untrack it is OD-10. `.env.example` is kept.
- **FR-035** [HYG, High]: CI on main enforces the A-B-A preview-auth and SSR sanitizer markers, as a twin of the local pre-push guard.
- **FR-036** [HYG, Low]: Version stamping records a real branch on a detached checkout of a known branch. If `__orphan__` is platform-owned, document it.

**Planning deliverables (lane DOCS — delivered in Phase A)**
- **FR-037** [PRD]: Researched BRD/PRDs exist for 12 areas (a superset of the required 9), each with a paired PIP. ✅ `prds-v2/`, `pips/`
- **FR-038** [JOURNEYS]: A 9-persona journey map exists, plus per-area flows in each PRD §7. ✅ `journeys.md`
- **FR-039** [CANVAS]: The canvas maps each area to status, owning spec, 021 task IDs and next action. ✅ `canvas.md`

### Out of scope — Deferred register (61 PRD FRs; names, not numbers)

| Proposed follow-up | PRD FRs | Why deferred |
|---|---|---|
| auth-profile-next | AUTH-FR-06..12 | Consent versioning and profile/schema work; regression-only now |
| public-seo-editorial | HOME-FR-09..12, 14 | Editorial/SEO execution needs an admin session and content review |
| sessions-host-ops | SES-FR-09, 10 | Recurrence and T-60 policy are owner-gated |
| clubs-trust-operations | CLB-FR-08, 11, 13 | Media lifecycle, owner exact-ID deletes, Sportall research |
| flex-result-proof | FLX-FR-03, 08, 14 | Two-phone device lane, Honours-as-XP (OD-9), QA cleanup |
| team-tournament-governance | TLG-FR-15, 16 | Two-account CUJs; fee/forfeit/playoff policy (OD-9) |
| commerce-runtime-proof | BUY-FR-03..09, 13 | Needs an approved sandbox purchase/refund matrix (BUY-G2/G3) |
| store-operations-connectors | MCP-FR-16, 17 | Fulfilment policy, connector setup guidance |
| membership-lifecycle-proof | MEM-FR-07, 08, 10, 12 | Renewal/cancel/expiry provider proof |
| admin-operations-quality | ADM-FR-11, 13 | Broad tab audit (ORL G1/G4) |
| messaging-connect | MSG-FR-01..06, 08..14 | Inbox/push/Ask/connect (ORL C1/C2, D2/D4, K1/K2) |
| deen-privacy-parity | DEEN-FR-01, 04..12 | Prayer authority, location, storage transition; aggregate OD-5 |

Also out of scope:
- HitPay LIVE (NO-GO, owner)
- PHD5-004 `/store` latency (perf spec)
- MCP 401 D-057
- `/sw.js` D-058

### Key Entities
- **OpenSessionSnapshot**: `{snapshotId, definitionVersion, asOf, expiresAt, scope, openSessions:{state,value}}`, where state ∈ {ok, zero, unknown, error, stale}.
- **RequestLocale**: `{locale, dir, source: route|cookie|profile|header|default}`. Created per request, serialized from the root, and owned by one provider.
- **AdminAuthority**: {admin, super_admin}. Scoped roles are separate.
- **JourneyEvent**: `{occurred_at|null, source, kind, label, ref_table, ref_id, actor}`, with cursor `(occurred_at, source, id)` and no contact fields.
- **ProductPatch (typed)**: a strict subset of the product schema. Protected keys (`id`, `is_active`, `validation_intent`…) are refused.
- **ProductLifecycle**: draft → published ↔ unpublished → archived → (restore) draft. Delete is allowed only if never ordered.
- **SignedUploadGrant**: `{path, expiresAt, productId, actor}`. Issued on confirm only, and attach binds by path.
- **StoreMutationAudit**: one durable row per changed operation, keyed by idempotency key.
- **PerkAvailability**: built | unbuilt ("Coming soon"). A pledge is absent.
- **RecurringRail**: plan-backed | ad-hoc | none. Only `none` (or a failed guard) fails closed.

## Success Criteria *(mandatory)*

### Measurable Outcomes
- **SC-001**: Home and /play open-session figures are identical in 10/10 anonymous loads on live.
- **SC-002**: 0 QA products are visible across /store, product URLs, reviews, search, sitemap, feeds and JSON-LD on live.
- **SC-003**: 0 "Sponsored slot unavailable" messages or empty ad frames appear for anonymous users across Home, /play and /store.
- **SC-004**: 7/7 locales are correct in first HTML, with 0 cross-request leaks in a 50-request mixed-locale test and 0 #418 on ar/ur probes.
- **SC-005**: A super_admin-only account opens 100% of the admin routes an admin can. A store_manager opens none of the admin-only routes.
- **SC-006**: 0 KPIs come from capped samples, and every admin list shows an exact total.
- **SC-007**: An admin finds a user's last 5 actions across sources in under 30 s from /admin/users.
- **SC-008**: 10/10 MCP gaps are closed, with preview/confirm and exactly one audit per change.
- **SC-009**: Scenarios B, C and E pass on live with QA accounts. D is reported BLOCKED.
- **SC-010**: CI rejects each of three test commits: a secret in `.env`, a stripped A-B-A marker and a stripped sanitizer marker.
- **SC-011**: 12 PRDs + 12 PIPs, the journey map and the canvas exist, and 100% of ORL/REQ/OL/PHD5 IDs are dispositioned in `traceability.md`.
- **SC-012**: A synthetic network capture of worship routes shows 0 analytics events and 0 ad/pixel requests.
- **SC-013**: 100% of FR-047 verification items have a recorded result (pass, fail-with-defect, or blocked-with-reason).

## Assumptions
- The owner publishes via Lovable from main. Agents never publish, never apply production migrations, and never message the Lovable agent.
- Signed-in Phase D lanes need the owner-supplied storageState/fixtures (OD-8). Until then they are BLOCKED, not FAIL.
- HitPay stays in sandbox. No live money, no card entry, and no agent-created accounts.
- R3 (commerce/admin/MCP competitive research) and R4 (metrics) were interrupted by usage limits. PRDs 07–10 cite official sources directly: Baymard 70.22% (updated 2025-09-22), MCP tools spec 2025-11-25, Supabase select docs and Shopify help. Each retrieval gap is flagged inline.
