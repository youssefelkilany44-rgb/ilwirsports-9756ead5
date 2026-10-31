# Feature Specification: Safe Release Convergence

**Feature Branch**: `work/ms-1028`

**Created**: 2026-10-30

**Status**: Draft

**Input**: User description: "Reconcile the previously discussed Phase C/D programme against current source, preserve completed fixes, and finish the real gaps: duplicate-safe session creation, host-controlled bench capacity and live session updates, payment/platform verification, honest TikTok Shop and Shopee exports, guarded MCP control, and recap/session polish. Keep spec 007 work separate, keep HitPay in sandbox, require approval for live mutations, and start Phase D only when the deployed build matches the pushed SHA."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Host creates a session without getting stranded (Priority: P1)

A host submits a valid session and receives clear progress, success, or delayed recovery guidance. The host is never sent to a temporary session address and is never encouraged to create a duplicate when the first request may still finish.

**Why this priority**: Session creation is the entry point for hosts; a false failure can strand the host and produce duplicate events.

**Independent Test**: Submit sessions under immediate, delayed, failed, and lost-response conditions and verify that each outcome has one safe recovery path and no temporary-address navigation.

**Acceptance Scenarios**:

1. **Given** a valid session submission, **When** persistence succeeds, **Then** the host reaches the persisted session and never the temporary presentation identifier.
2. **Given** a submission whose outcome is still unknown after a delay, **When** the host reviews recovery options, **Then** the draft is preserved, the host can continue waiting or check existing sessions, and no automatic second submission occurs.
3. **Given** a delayed response that eventually succeeds, **When** the host chose to keep waiting, **Then** the original successful response opens the one persisted session.

---

### User Story 2 - Host and players see one live roster and team sheet (Priority: P1)

A host sets per-team bench capacity during creation or later editing. Hosts and players see joins, leaves, seat claims, releases, moves, and team changes appear without manually refreshing, while session join capacity and permissions remain intact.

**Why this priority**: Contradictory or stale rosters undermine matchday coordination and can exclude players from valid seats.

**Independent Test**: With two populated viewer sessions, change bench settings and perform roster/lineup actions from the other session; verify both views, reconnection, denied access, and concurrent capacity limits.

**Acceptance Scenarios**:

1. **Given** a Football or Futsal lineup, **When** a host sets a valid per-team bench capacity, **Then** every team-sheet and sharing surface displays the same capacity.
2. **Given** seated substitutes, **When** a host attempts to reduce capacity below the number who must remain seated, **Then** the change is refused and no player is removed.
3. **Given** an open session page, **When** another permitted actor joins, leaves, or changes a lineup spot, **Then** the page updates without manual refresh and reconciles after reconnecting.
4. **Given** a viewer without permission, **When** private roster or lineup data changes, **Then** no private payload or unauthorized action becomes available.

---

### User Story 3 - Customers and operators retain payment and notification truth (Priority: P1)

A customer or operator uses existing payment and communication journeys with environment-appropriate credentials, verified payment transitions, preference-aware delivery, and honest device expectations.

**Why this priority**: Money, entitlement, and notification errors can cause financial harm and unwanted contact even when session screens work correctly.

**Independent Test**: Exercise sandbox success, invalid/replayed payment callbacks, unauthorized actions, preference refusals, and notification fallbacks without enabling live charging.

**Acceptance Scenarios**:

1. **Given** an unsigned, wrongly signed, replayed, mismatched, or unauthorized payment event, **When** it is processed, **Then** no order, entitlement, boost, membership, or attendance state is activated.
2. **Given** separate sandbox and live configuration, **When** sandbox is active, **Then** only sandbox configuration is used and no secret value is displayed.
3. **Given** a recipient who opted out or is in quiet hours, **When** a campaign is previewed or dispatched, **Then** delivery respects that preference and the result is auditable.
4. **Given** a browser or mobile OS with limited notification support, **When** enhanced actions are unavailable, **Then** the user still receives the supported plain notification/deep-link fallback without a lock-screen promise.

---

### User Story 4 - Staff export only complete marketplace rows (Priority: P2)

A staff member exports selected products, or all active physical products when none are selected, into TikTok Shop Malaysia or Shopee workbooks. Digital and incomplete items are clearly excluded with actionable reasons.

**Why this priority**: Marketplace uploads can publish incorrect commercial data; completeness is more important than producing a plausible-looking file.

**Independent Test**: Export mixed selected and unselected catalogs with physical, digital, variant, and incomplete products; reopen the workbooks and compare every row and template field.

**Acceptance Scenarios**:

1. **Given** selected products, **When** staff export, **Then** only selected eligible physical products and their real variants are candidates.
2. **Given** no selection, **When** staff export, **Then** all and only active physical products are candidates and digital exclusions are reported.
3. **Given** missing image, parcel, price, stock, SKU, or required template data, **When** a row is built, **Then** it is rejected with the specific reason rather than assigned an invented default.
4. **Given** verified seller-centre templates, **When** the workbook is reopened, **Then** sheet names, column order, values, and variation rows match those templates.

---

### User Story 5 - Authorized assistants perform only guarded actions (Priority: P2)

A player, host, or staff member uses an assistant for supported session, store, and administration actions. Reads and mutations follow the same authority as the product, and sensitive mutations require a current confirmation of the exact preview.

**Why this priority**: A second control surface must not become a permission bypass or produce changes the user did not review.

**Independent Test**: Run the role/action matrix with missing, stale, reused, wrong-actor, and changed-state confirmations and verify both returned guidance and unchanged protected state.

**Acceptance Scenarios**:

1. **Given** a player without host or staff authority, **When** the player attempts a protected action, **Then** the action is refused with a safe next step and no protected write occurs.
2. **Given** a sensitive host or staff mutation, **When** confirmation is missing or does not match the preview and actor, **Then** the mutation is refused.
3. **Given** a valid bench preview, **When** the host confirms it, **Then** the assistant and product persist the same bench capacity through the same authorization rules.
4. **Given** premium-slug and identifier-fallback sessions, **When** review or story links are requested through different surfaces, **Then** their title, destination, and fallback semantics agree.

---

### User Story 6 - Players find honest session stories and worship guidance (Priority: P3)

A player opens a recap, automatic session story, venue or mosque directions, player profile, Qibla, prayer, and Matchday surfaces on a phone. Each available action works and unavailable data has a clear fallback.

**Why this priority**: These surfaces complete the session experience, but must not introduce fabricated worship, location, review, or article claims.

**Independent Test**: Visit populated, empty, failed, restricted, and success states at 375px and verify story-link consistency, external directions, worship fallbacks, and profile actions.

**Acceptance Scenarios**:

1. **Given** an automatically generated public session story, **When** a viewer opens the recap, **Then** a working story link replaces the manual draft-creation action.
2. **Given** no public story, **When** a viewer opens the recap, **Then** an honest unavailable state appears and no private draft address is exposed.
3. **Given** unavailable mosque or prayer data, **When** a viewer requests guidance, **Then** the surface offers a truthful retry or fallback and never invents the nearest place or time.
4. **Given** a 375px viewport and reduced motion, **When** Matchday and worship content is opened, **Then** controls remain readable and usable without horizontal overflow.

---

### Edge Cases

- A create request commits but its response is lost, arrives after the recovery prompt, or is clicked twice.
- Session creation succeeds but secondary lineup setup or host seating fails.
- Bench reduction coincides with a formation change or another player claiming the last substitute seat.
- A participant leaves while holding a lineup spot; a delete event is missed; the browser reconnects or resumes from suspension.
- A viewer is signed out, unauthorized, or belongs to a private session while realtime updates occur.
- Payment callback has an invalid signature, wrong environment, mismatched amount/currency/order, or was already processed.
- Product has no variants, multiple variations, known zero stock, missing stock, missing price, non-MYR currency, missing image, or variant-specific parcel values.
- Actual marketplace template differs from the provisional mapping or is unavailable.
- Confirmation expires, is replayed, belongs to another actor/tool, or no longer matches the target state.
- Story is pending, public but not search-indexable, a private draft, absent, or has no premium slug.
- Mosque directory, prayer source, image URL, or external map handoff fails.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Session navigation MUST use only a persisted session identifier; temporary presentation identifiers MUST NOT become destinations.
- **FR-002**: A delayed creation outcome MUST preserve the draft and offer non-duplicating recovery while the original request remains eligible to complete.
- **FR-003**: The six previously reported session blockers MUST be verified against current behaviour before any replacement implementation is attempted.
- **FR-004**: Hosts MUST be able to set per-team bench capacity for Football and Futsal during creation and after creation without changing session join capacity implicitly.
- **FR-005**: Bench reduction MUST be atomic and MUST NOT drop players or fall below the number of substitutes who must remain seated.
- **FR-006**: Participant joins, leaves, and status changes plus lineup spot and settings changes MUST update open authorized session views without manual refresh and reconcile after reconnection.
- **FR-007**: Realtime and lineup behaviour MUST preserve existing privacy, authorization, and join-capacity rules and MUST distinguish failed reads from genuine emptiness.
- **FR-008**: Include-host seating, team-sheet callouts, pitch data, and shared lineup text MUST agree on one authoritative roster/lineup state.
- **FR-009**: Payment processing MUST remain in sandbox for this feature and MUST bind payment transitions to verified environment, signature, order, amount, currency, and replay rules.
- **FR-010**: Invalid or unauthorized payment events MUST NOT activate purchases, entitlements, membership, attendance, rewards, or boosts, and secrets MUST NOT appear in user-visible output.
- **FR-011**: Campaign and notification delivery MUST respect authorization, audience scope, opt-outs, minimal mode, quiet hours, preview, confirmation where required, and audit.
- **FR-012**: Notification behaviour MUST be described only within actual browser/OS capabilities and MUST retain a supported plain fallback when enhanced actions are unavailable.
- **FR-013**: Marketplace export MUST support selected products and, when none are selected, all active physical products, with the scope stated next to the action.
- **FR-014**: Digital products MUST be excluded and reported; each physical variant MUST produce one candidate row and a product without variants MUST produce one candidate row.
- **FR-015**: Marketplace rows MUST use only source-backed identifiers, prices, stock, images, currency, variation, and parcel data; missing values MUST cause a specific rejection, not a default.
- **FR-016**: Marketplace workbooks MUST NOT be called seller-centre-ready until their exact current templates have been verified.
- **FR-017**: Assistant-accessible mutations MUST use the same owning authorization path as the product and MUST NOT introduce a parallel privilege or money-write path.
- **FR-018**: Sensitive assistant mutations MUST require a current actor-bound, action-bound, target-bound confirmation of the unchanged preview; stale, reused, or mismatched confirmations MUST fail before writing.
- **FR-019**: Invalid assistant actions MUST return safe structured guidance without exposing private, payment, worship, credential, or profile data.
- **FR-020**: Recap MUST link to the automatically generated public session story when available and MUST provide an honest unavailable state without exposing private drafts.
- **FR-021**: Review and story destinations MUST use consistent premium-slug and identifier-fallback rules across product, assistant, sharing, and metadata surfaces.
- **FR-022**: Venue and mosque directions MUST use the canonical external handoff; unavailable directory or prayer data MUST produce a truthful retry/fallback rather than a guessed answer.
- **FR-023**: Existing Matchday, mosque, Qibla, WhatsApp, and player-profile implementations MUST be reused and verified before new presentation systems are introduced.
- **FR-024**: Every changed surface MUST provide appropriate loading, empty, restricted, failed, and success states and remain usable at 375px with reduced motion.
- **FR-025**: Live mutations and publication MUST require explicit action-specific owner approval; Phase D MUST begin only after deployed build identity matches the pushed SHA.

### Key Entities *(include if feature involves data)*

- **Session**: The hosted sporting event, its persisted identity, schedule, join capacity, visibility, and lifecycle.
- **Participant**: A person's authorized relationship to a session, including active status and payment/attendance context where permitted.
- **Lineup**: The session's teams, formation, per-team starter/substitute limits, and seated players.
- **Payment event**: A verified payment-provider transition tied to one order and environment, subject to replay protection.
- **Catalog product/variant**: The source-backed physical or digital sellable item, its active state, variation, price, stock, media, and parcel facts.
- **Export rejection**: A product or variant excluded from an export with a human-actionable completeness reason.
- **Assistant confirmation**: Proof that the same actor reviewed the exact sensitive action and target state before mutation.
- **Session story**: The automatically generated public, non-indexed, pending, draft, or absent article associated with a session.
- **Verification evidence**: The separate source, local, live-data, and deployed-browser proof attached to each claimed outcome.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In 100% of tested immediate, delayed, failed, and lost-response creation cases, users reach either the persisted session or a safe recovery state, with zero temporary-address navigations and zero automatic duplicate submissions.
- **SC-002**: In the two-viewer acceptance run, 100% of exercised join, leave, claim, release, move, and settings changes appear without manual refresh under normal connectivity, and 100% of intentionally missed-event reconnect cases reconcile afterward.
- **SC-003**: Across all bench boundary tests, zero players are silently removed, zero unauthorized writes occur, and no accepted state exceeds its per-team substitute capacity.
- **SC-004**: 100% of invalid, mismatched, unauthorized, and replayed payment test events produce no purchase or entitlement activation, and no tested interface exposes a secret.
- **SC-005**: 100% of campaign recipients in the acceptance fixtures remain consistent with their audience and delivery preferences, and enhanced-notification fallbacks remain usable in every limited-capability fixture.
- **SC-006**: Marketplace fixtures produce zero digital rows and zero rows with invented values; 100% of incomplete candidates carry at least one specific rejection reason, and verified-template workbooks reopen with 100% expected columns.
- **SC-007**: 100% of sensitive assistant mutations in the role/action matrix refuse missing, stale, reused, wrong-actor, wrong-action, and changed-state confirmation before protected writes.
- **SC-008**: 100% of story/review fixtures agree on title, destination, and fallback across tested surfaces, with zero private draft links exposed.
- **SC-009**: All changed phone-sized journeys have zero unintended horizontal overflow at 375px and expose distinct loading, empty, restricted, failed, and success states wherever those states can occur.
- **SC-010**: 100% of completion reports distinguish source, local, live-data, and deployed evidence; Phase D contains zero runs against a build whose deployed identity differs from the pushed SHA.

## Assumptions

- Existing source-ready fixes and shared server paths are reused; this is verification and completion, not a rebuild.
- Bench capacity is per team and does not itself increase the number of people who may join a session.
- If creation has no end-to-end idempotency guarantee, delayed recovery does not automatically retry the write.
- Selected-product export is the default when a selection exists; otherwise the action clearly states that it covers all active physical products.
- Actual current marketplace templates are external prerequisites for seller-centre-ready acceptance; provisional mappings may be developed but not represented as verified.
- Real authenticated fixtures, a second account, sandbox merchant configuration, and supported devices are required for their respective runtime proofs; missing prerequisites remain blockers.
- Only an authorized live-data path may establish migration and schema state, and every live mutation requires separate owner approval.
- Spec 007 T051/T053/T066 and its eight blocked rows retain their existing ownership and are not duplicated in this feature.
- Broad visual redesign, new campaign capabilities, and unrelated open tasks from earlier specs are outside the safe first-release scope.
