# Feature Specification: Trust, Admin Authority & MCP Store Closure

**Feature Branch**: `fix/017-launch-blockers` (existing branch; do not switch)
**Created**: 2026-10-16
**Status**: Phase A specification; implementation not started by this package
**Baseline**: `origin/main` = live `/version.json` build = `e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe`
**Input**: Owner direction (2026-10-16): close public trust problems found in Phase D5, fix admin role and row limits, give admins a user-journey view, close every MCP store-management gap so the whole catalogue is manageable from the ILWIR SPORTS connector, re-run Scenarios B–E correctly, write PRDs for every area and a product implementation canvas, all via Spec Kit two-model flow (frontier plans, fast model implements).

## Clarifications

### Session 2026-10-16

- Q: Which accounts may Phase D use? → A: Owner-provided QA accounts in an out-of-repo env file (admin x2, Plus x1, Free x3). No Pro account exists; Pro scenarios are BLOCKED unless the founder runs them in their own session.
- Q: Does `super_admin` inherit everything `admin` can do? → A: Yes. Any check that asks "is admin" must accept `admin` OR `super_admin`, in SQL and in TypeScript. Other staff roles (`store_manager`, `tournament_manager`, `moderator`) keep scoped powers only.
- Q: What does a public counter count? → A: Open upcoming public sessions: not cancelled, not completed, start time now or later, publicly visible. Home and /play show the same number.
- Q: How are QA/test products hidden? → A: They must not appear on any public catalogue surface. Data fix is preferred; a durable test flag is allowed if the plan proves the data fix cannot hold.
- Q: Can MCP hard-delete a product? → A: Only when it has zero order lines, with preview-then-confirm. Products with orders can only be archived. Archived products can be restored to draft.
- Q: Is HitPay LIVE in scope? → A: No. Verdict stays NO-GO; plan IDs NULL stays an owner item. Sandbox only.
- Q: Ads failure state? → A: Public users never see "Sponsored slot unavailable" or an empty frame; the slot collapses. Staff may see a diagnostic badge.
- Q: Barakah Fund in Scenario E? → A: It was removed from perks on 2026-09-06. Scenario E must assert it is absent, and that every unbuilt perk shows "Coming soon", not that Barakah Fund exists.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Public visitor sees honest, consistent numbers and content (Priority: P1)

A first-time visitor lands on Home, /play, /sessions and /store. Every number agrees, no test products show, no broken ad placeholders appear, the city shown is theirs (or neutral), and the language they chose renders on first paint without flashing English.

**Why this priority**: Trust is the conversion floor. Mismatched counters (41 vs 51), QA products and "slot unavailable" frames are the first things a stranger sees.

**Independent Test**: Anonymous browser at 375px on live URL; compare counters, scan catalogue for QA titles, scan for placeholder text, set `ilwir_locale=ar` cookie and confirm first HTML has `lang="ar" dir="rtl"` with Arabic strings.

**Acceptance Scenarios**:

1. **Given** an anonymous visitor, **When** Home and /play load within one minute of each other, **Then** the "open sessions" figure is identical on both.
2. **Given** QA products exist in the database, **When** an anonymous visitor opens /store, a product page or the sitemap, **Then** no QA product is listed or reachable.
3. **Given** the ad network fails or returns no fill, **When** a public user views /play, **Then** no placeholder text or empty frame is rendered.
4. **Given** two concurrent requests with different locale cookies, **When** both are server-rendered, **Then** each response renders its own locale (no cross-request leak).
5. **Given** a user with no location set, **When** Home renders, **Then** no hardcoded "Kuala Lumpur" appears; a neutral label or the user's own city appears.
6. **Given** a radius filter returns zero sessions, **When** /sessions renders, **Then** the empty state offers "Widen radius" and "Show all", and choosing either returns results when any exist.

---

### User Story 2 - Super admin and admin have identical admin authority (Priority: P1)

An operator with `super_admin` opens every admin route and every admin server function and gets the same access an `admin` gets. Scoped staff roles stay scoped.

**Why this priority**: Founder accounts hold `super_admin`; today ~70 checks match literal `admin` only, so the top role is silently locked out of telemetry, diagnostics and RLS-protected tables.

**Independent Test**: With QA_ADMIN (admin) and a super_admin account, call each admin read surface; both succeed. With QA_FREE, all return forbidden.

**Acceptance Scenarios**:

1. **Given** a user with only `super_admin`, **When** SQL evaluates `has_role(uid,'admin')`, **Then** it returns true.
2. **Given** a user with only `store_manager`, **When** SQL evaluates `has_role(uid,'admin')`, **Then** it returns false.
3. **Given** a user with only `super_admin`, **When** they open Mission Control telemetry, staff diagnostics, competitions hub, truth and login-audit surfaces, **Then** data loads.
4. **Given** an admin notification fan-out (orders, campaigns, organizer, visibility, session signals), **When** recipients are resolved, **Then** both admin and super_admin users receive it, each exactly once.

---

### User Story 3 - Admin lists are complete, not silently truncated (Priority: P1)

An admin viewing orders, analytics, installs, audit logs, errors and XP audit sees accurate totals and can page through every row.

**Why this priority**: Fixed limits (200/500/1000/2000/5000) make totals wrong without warning once data grows.

**Independent Test**: Seed or use a list with more rows than one page; confirm total count is exact, next page loads remaining rows, and a "showing X of Y" label appears.

**Acceptance Scenarios**:

1. **Given** more orders than one page, **When** admin opens /admin/orders, **Then** the header shows the exact total and pagination reaches the last order.
2. **Given** an aggregate KPI (analytics, installs, XP, achievements), **When** it is computed, **Then** it comes from a server-side count/aggregate, not from summing a capped row sample.
3. **Given** any capped admin list, **When** the cap is hit, **Then** the UI says the list is partial and offers the next page; no silent truncation.

---

### User Story 4 - Admin dashboard tells the truth when the session lapses (Priority: P2)

When an admin's session expires, Mission Control shows "Session expired — sign in again" instead of blank KPI cards.

**Independent Test**: Load Mission Control, invalidate the token, refetch; KPI area shows expired state with a sign-in action; no blank/zero cards.

**Acceptance Scenarios**:

1. **Given** an auth lapse, **When** KPIs refetch, **Then** an explicit expired state with re-auth action renders.
2. **Given** a genuine empty result, **When** KPIs load, **Then** an "no data yet" state renders, distinct from expired and from error.

---

### User Story 5 - Admin can read one user's full journey (Priority: P2)

From /admin/users, an admin opens a player and sees a single chronological timeline: signup, onboarding, sessions joined/hosted/checked-in, payments and orders, club joins, support threads, reports and suspensions, memberships, and analytics page events.

**Why this priority**: Support and fraud decisions today require opening five tabs; there is no unified journey.

**Independent Test**: Open QA_FREE's command sheet; Journey tab lists events newest-first across at least four sources, paginated, with source labels, and no sensitive private fields.

**Acceptance Scenarios**:

1. **Given** a user with activity across sources, **When** admin opens Journey, **Then** events from each source appear merged by time with type label and link to the owning record.
2. **Given** a non-admin, **When** they call the journey function, **Then** it is forbidden and the attempt is audit-logged.
3. **Given** more events than one page, **When** admin scrolls, **Then** older events load by cursor.
4. **Given** private contact fields, **When** the journey renders, **Then** phone/email/DOB are not included.

---

### User Story 6 - Store staff manage the entire catalogue through MCP (Priority: P1)

A store manager using the ILWIR SPORTS connector can do everything the admin UI can for products: create, typed edit, schedule publish, early access, customer input fields, capability fields, packages, variants (including clearing), media including video and 360 spin, digital assets with signed upload, publish, unpublish, archive, restore, and delete-if-never-ordered.

**Why this priority**: Owner wants full product manageability from the connector; today 10 gaps force the admin UI.

**Independent Test**: Run each new/extended tool in preview then confirm against a QA draft product; read back via existing read tools; ensure audit row per mutation; ensure a non-staff caller is rejected.

**Acceptance Scenarios**:

1. **Given** an archived product, **When** staff run set-active with mode restore and confirm, **Then** product returns to draft, hidden from catalogue.
2. **Given** a product with zero order lines, **When** staff request delete and confirm, **Then** it is removed; **Given** one or more order lines, **Then** delete is refused with code `has_orders` and archive is suggested.
3. **Given** a draft patch with an unknown or protected key, **When** submitted, **Then** it is rejected with a field-level error before any write.
4. **Given** customer input schema, publish_at, early_access_until, capability fields, package links, **When** set via MCP, **Then** they persist and validate with the same rules as the admin UI.
5. **Given** a variants call with an empty list and `clear: true` confirm, **When** executed, **Then** all variants are removed; without `clear`, empty input is rejected.
6. **Given** video or spin media, **When** attached via MCP, **Then** they validate (spin ≤72 frames, https URLs) and render on the product page.
7. **Given** a digital asset, **When** staff request an upload, **Then** they receive a short-lived signed upload URL to the private bucket, and attach records the storage path, never a public URL.
8. **Given** any MCP store mutation, **When** it succeeds, **Then** one audit event records actor, tool, product, before/after keys.

---

### User Story 7 - Membership and perk truth (Scenarios B–E) (Priority: P2)

Phase D re-runs membership Scenarios B–E with correct assertions: B (Free user sees upgrade paths and correct prices), C (Plus user sees Plus perks active and Pro/Elite as upgrades), D (Pro, BLOCKED without account), E (every unbuilt perk shows "Coming soon"; Barakah Fund absent).

**Independent Test**: Log in as QA_FREE and QA_PLUS; compare membership pages to tier table (free 0 / plus 1200 / pro 2900 / elite 5900 cents) and to `UNBUILT_PERKS`.

**Acceptance Scenarios**:

1. **Given** a perk key in the unbuilt set, **When** any membership surface renders it, **Then** it carries "Coming soon" and no purchase claim depends on it.
2. **Given** the perk list, **When** rendered, **Then** no Barakah Fund entry appears.
3. **Given** paid plan IDs are NULL, **When** a user tries to subscribe, **Then** the page fails closed with an honest "not available yet" state, never a dead checkout.

---

### User Story 8 - Release hygiene stays enforced (Priority: P2)

Secrets never land in the repo; the A-B-A preview-auth guard is enforced on every push to main by CI as well as locally; the deployed `/version.json` names a real branch.

**Acceptance Scenarios**:

1. **Given** a commit adding a non-public key to `.env`, **When** CI runs, **Then** it fails naming the key.
2. **Given** a push to main that strips the A-B-A marker, **When** CI runs, **Then** it fails.
3. **Given** a deploy from main, **When** `/version.json` is read, **Then** `branch` is `main` (not `__orphan__`) or the field is explicitly documented as platform-owned.

---

### Edge Cases

- Counter cache: Home caches 60s; the shared definition must tolerate the same cache on both surfaces so numbers match within one cache window.
- Session time zones: "upcoming" compares UTC instants; sessions starting exactly now count as upcoming.
- Private and invite-only sessions never enter public counts.
- A user holding both `admin` and `super_admin` must receive admin notifications once, not twice.
- Restore of a product whose slug now collides with a live product: refuse with a slug error, suggest duplicate slug.
- Delete race: an order arrives between preview and confirm; confirm re-counts and refuses.
- Spin frames over 72, non-https media, or video without poster: rejected with field errors.
- Signed upload URL expiry: attach after expiry fails cleanly; no orphan public object.
- Locale cookie with invalid value: fall back to `en` on server and client identically.
- RTL locales (ar, ur): `dir="rtl"` must be server-rendered, not patched after hydration.
- Journey for a deleted/suspended user: still viewable by admin; shows suspension events.
- Ads blocked by extension: same collapse as no-fill.

## Requirements *(mandatory)*

### Functional Requirements

**Public trust (lane PUBLIC)**

- **FR-001** [PHD5-003, High]: Locale state MUST be created per request on the server and per app instance on the client; no module-level shared store may hold a request's locale.
- **FR-002** [PHD5-003, High]: Server-rendered HTML MUST carry the request's locale in `lang`, `dir` and visible strings on first paint.
- **FR-003** [COUNTERS, High]: Home and /play MUST compute "open sessions" from one shared definition (not cancelled, not completed, starts now or later, public visibility) through the same data access path.
- **FR-004** [COUNTERS, Medium]: Player count shown publicly MUST come from one shared definition used by every public surface that shows it.
- **FR-005** [COUNTERS, Medium]: No public or admin surface MAY hardcode a city name; use the user's city, the session's city, or a neutral label.
- **FR-006** [ADS, High]: When an ad slot has no fill, errors, is blocked or is disabled, public users MUST see nothing (slot collapses, no reserved gap); staff MAY see a diagnostic badge.
- **FR-007** [QA-PRODUCTS, High]: QA/test products MUST NOT appear on public catalogue lists, product pages, search, sitemap or structured data.
- **FR-008** [SESSIONS-EMPTY, Medium]: When a radius filter yields zero sessions, /sessions MUST offer widen-radius and show-all actions and state how many sessions exist beyond the radius.
- **FR-009** [D-055, Low]: The legal consent gate behaviour MUST be verified by test and the ledger item closed with evidence; no code change unless the test fails.
- **FR-010** [PHD5-002, Low, optional]: Each public route MUST render exactly one `h1`.

**Admin authority & limits (lane ADMIN)**

- **FR-011** [ADMIN-ROLE, Critical]: The database role check for `admin` MUST return true for users holding `super_admin`; signature, security mode, search path and grants MUST be unchanged.
- **FR-012** [ADMIN-ROLE, Critical]: Every TypeScript admin check MUST use the single canonical admin-authority helper; literal `roles.includes("admin")` admin gates MUST be removed.
- **FR-013** [ADMIN-ROLE, High]: Admin recipient lookups MUST include admin and super_admin, de-duplicated per user.
- **FR-014** [ADMIN-ROLE, High]: Scoped roles (`store_manager`, `tournament_manager`, `moderator`) MUST NOT gain admin authority.
- **FR-015** [ADMIN-LIMITS, High]: Admin KPIs and totals MUST be computed by server-side count/aggregate, never by summing a capped sample.
- **FR-016** [ADMIN-LIMITS, High]: Admin row lists MUST page (offset or cursor) with exact totals and a visible "showing X–Y of Z".
- **FR-017** [ADMIN-DASH, Medium]: Mission Control MUST distinguish auth-expired, error, empty and loaded states for KPI cards.
- **FR-018** [ADMIN-JOURNEY, High]: Admins MUST be able to view one user's merged, time-ordered journey across: profile/signup, onboarding, sessions (join/host/check-in/leave), participant payments, store orders, club membership, support threads, reports, suspensions, membership changes, and analytics page events.
- **FR-019** [ADMIN-JOURNEY, High]: The journey MUST be admin-only, audit-logged on read, cursor-paginated, and MUST exclude private contact fields.

**MCP store closure (lane MCP)**

- **FR-020** [MCP-G1, High]: MCP MUST restore an archived product to draft (hidden) via preview/confirm.
- **FR-021** [MCP-G2, High]: MCP MUST delete a product only when it has zero order lines, re-checked at confirm; otherwise refuse with `has_orders`.
- **FR-022** [MCP-G3, High]: MCP draft edits MUST accept only typed, known product fields; unknown and protected keys MUST be rejected before write.
- **FR-023** [MCP-G4, Medium]: MCP MUST set/clear a product's customer input schema with the same validation as checkout uses.
- **FR-024** [MCP-G5, Medium]: MCP MUST set/clear `publish_at` and `early_access_until`; scheduled publish MUST still pass publish readiness.
- **FR-025** [MCP-G6, Medium]: MCP media management MUST support video (url, poster, aspect, size), spin frames (≤72) and primary media selection.
- **FR-026** [MCP-G7, Medium]: MCP variants MUST be typed; clearing all variants MUST require explicit `clear` and confirm.
- **FR-027** [MCP-G8, Medium]: MCP digital assets MUST support a short-lived signed upload to the private bucket and attach by storage path.
- **FR-028** [MCP-G9, Medium]: MCP MUST set product capability fields (`requires_package`, `free_claim_limit`, `download_limit`, `external_url`, `preorder`, `unlock_level`, `club_id`, `collection_id`, `compare_at_price_cents`) with catalogue-truth validation.
- **FR-029** [MCP-G10, Medium]: MCP MUST link/unlink products to packages with the same rules as the admin UI.
- **FR-030** [MCP-ALL, Critical]: Every new or changed MCP store mutation MUST require store staff, default to preview, write only on confirm, emit exactly one audit event, and be registered and counted by the registry tests.

**Scenarios & hygiene (lane OPS)**

- **FR-031** [SCEN-BE, Medium]: Unbuilt perks MUST render "Coming soon" on every membership surface; Barakah Fund MUST be absent.
- **FR-032** [SCEN-BE, Medium]: Paid tiers with no plan ID MUST fail closed with an honest unavailable state.
- **FR-033** [SCEN-BE, Medium]: The Phase D prompt MUST encode Scenarios B–E with corrected assertions, QA account mapping and Pro = BLOCKED.
- **FR-034** [HYG, High]: CI MUST fail when a non-public key is committed in `.env` (allow-list: `*_PUBLISHABLE_KEY`, `*_URL`, `*_PROJECT_ID`, `VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN`).
- **FR-035** [HYG, High]: CI on main MUST enforce the A-B-A preview-auth guard and SSR sanitizer markers (twin of local pre-push guard).
- **FR-036** [HYG, Low]: Version stamping MUST record a real branch when building from a detached checkout of a known branch; `__orphan__` MUST be documented if platform-owned.

**Planning deliverables (lane DOCS, Phase A)**

- **FR-037** [PRD, High]: PRDs MUST exist for Store, Sessions, Clubs, Flex League, Team League, Membership, Admin (analytics/journey), MCP connector, and Auth/Profile, each with goals, journeys, requirements, metrics and open items.
- **FR-038** [JOURNEYS, High]: A journey map MUST cover visitor, player, host, club owner, league organiser, store buyer, member, store manager and admin.
- **FR-039** [CANVAS, Medium]: A product implementation canvas MUST map each area to status (shipped/partial/gap), owning spec, and next action.

### Key Entities

- **Open Upcoming Session (definition)**: a session whose status is not cancelled/completed, start ≥ now, visibility public. Single source for public counts.
- **Admin Authority**: the set {admin, super_admin}; any "is admin" decision uses it.
- **Journey Event**: (occurred_at, source, kind, label, ref_table, ref_id, actor) — derived read model; no new stored table required unless the plan proves performance needs one.
- **Product Patch (typed)**: strict subset of product schema fields allowed for draft edits.
- **Product Lifecycle State**: draft → published ↔ unpublished → archived → (restore) draft; delete only when never ordered.
- **Signed Upload Grant**: short-lived URL + storage path in private bucket bound to a product.
- **Perk Availability**: built vs unbuilt; unbuilt renders "Coming soon".

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Home and /play open-session figures are identical in 10/10 anonymous loads on live.
- **SC-002**: 0 QA products visible across /store, product URLs, search and sitemap on live.
- **SC-003**: 0 occurrences of "Sponsored slot unavailable" or empty ad frames for anonymous users across Home, /play, /store.
- **SC-004**: 7/7 locales render correct `lang`/`dir`/strings in first HTML; 0 cross-request leaks in a 50-request mixed-locale test.
- **SC-005**: A super_admin-only account opens 100% of admin routes an admin can; a store_manager opens none of the admin-only ones.
- **SC-006**: 0 admin KPIs derived from capped samples; every admin list shows exact total.
- **SC-007**: An admin locates a user's last 5 actions across sources in under 30 seconds from /admin/users.
- **SC-008**: 10/10 MCP gaps closed; every catalogue operation possible in the admin UI is possible via MCP with preview/confirm and audit.
- **SC-009**: Scenarios B, C, E pass on live with QA accounts; D reported BLOCKED honestly.
- **SC-010**: CI rejects a test commit with a secret in `.env` and a test commit stripping the A-B-A marker.
- **SC-011**: PRDs for 9 areas, a 9-persona journey map and a canvas exist and are referenced from tasks.

## Assumptions

- Live deploy happens via Lovable Publish from main by the owner; agents never publish.
- Migrations are applied by the owner via the runbook; agents verify via read-only catalog queries.
- QA account credentials stay in `C:/Users/joo/AppData/Local/Temp/ilwir-d5/qa-accounts.env`, never in the repo; owner rotates after Phase D.
- HitPay stays sandbox; paid tiers remain unpurchasable until plan IDs exist.
- Existing admin UI product rules (`product-authority.server.ts`, `product-lifecycle.ts`, `store-product-schema.ts`) are the source of truth for MCP parity.
- Phase B implementer is a fast model; tasks must be execution-grade with exact paths and code shape.
- Out of scope: HitPay LIVE, D-056 owner items, D-057 MCP 401 (separate auth spec), D-058 `/sw.js`, PHD5-004 /store latency (perf spec).
