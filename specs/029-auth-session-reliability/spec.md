# Feature Specification: Reliable authentication and session journeys

**Feature Branch**: `codex/029-auth-session-reliability`

**Created**: 2026-11-05

**Status**: Phase A reviewed — Phase B starting

**Input**: Owner-reported sign-in, signup, session, chat and mobile-keyboard failures, plus existing session/store/MCP release requirements.

## User Scenarios & Testing

### User Story 1 — Return to the intended session after authentication (P0)

A guest opens a session link, signs in or creates an account, and reaches the permitted destination. Email/password, Google and Apple sign-in should either complete or explain a recoverable failure without an endless loading state.

**Independent test**: With approved isolated accounts, open a public and a private invitation link while signed out; exercise existing-account sign-in, new-account confirmation where configured, and each available social provider. Verify the final destination and role.

1. **Given** a valid invitation, **when** its intended recipient completes an allowed authentication and onboarding flow, **then** the same invitation can be redeemed without revealing it to unauthorized viewers.
2. **Given** an expired invitation, cancelled provider flow, failed confirmation, unavailable service or interrupted connection, **when** the user returns, **then** they see an accurate recovery action rather than a false success or indefinite redirect.
3. **Given** a private invitation or authentication callback, **when** diagnostic or analytics events are emitted, **then** invitation credentials and callback tokens are excluded.
4. **Given** an authentication request remains unsettled while the app page is still active, **when** 20 seconds have elapsed, **then** the page shows a truthful still-working state and a safe recovery/check action. It must not falsely claim failure or automatically repeat an uncertain signup; a late result must not override a newer journey. Twenty seconds is the initial user-visible recovery threshold, not a claim about provider availability.

### User Story 2 — Open and operate a session (P0)

A host, player or permitted guest opens a session and can see the controls appropriate to their role. An unavailable section or failed load does not falsely say an authorized session is absent.

**Independent test**: Open an isolated session as host, participant, signed-out visitor and unrelated user; exercise creation, editing, joining, leaving, lineup and host actions, including failure and retry.

1. **Given** an allowed user and valid session, **when** a dependent service fails, **then** the page presents a truthful, recoverable state and preserves unrelated authorized controls where practical.
2. **Given** a private session or an unprivileged role, **when** its data or actions are requested, **then** existing access rules remain enforced.

### User Story 3 — Send a session message with truthful status (P1)

A participant can tell whether their message was sent, is pending, failed, or has an uncertain outcome, and can recover without unknowingly sending duplicates.

**Independent test**: Send a synthetic message with successful delivery, explicit rejection, network failure, delayed response and reconnect; verify visible status and the number of saved messages.

1. **Given** a confirmed send failure, **when** the user retries, **then** the message can be retried without blocking the composer.
2. **Given** an uncertain outcome, **when** a retry would risk duplication, **then** the user is shown an honest recoverable state until safe reconciliation is possible.

### User Story 4 — Use mobile forms with the keyboard open (P1)

A user types in session creation, chat and other affected shared forms without action controls floating across content, hiding the input, or leaving a large avoidable keyboard gap.

**Independent test**: On Android Chrome and iOS Safari, and on native iOS/Android where those releases are supported, open and close the keyboard at 320- and 375-CSS-pixel widths. Repeat focus changes and measure the action bar, visible viewport, keyboard and any operating-system accessory area.

### User Story 5 — Trust store and assistant controls (P1)

Authorized staff can use existing store and assistant capabilities to create or edit product information, prices and permitted payment options; players, hosts and staff see session actions appropriate to their role.

**Independent test**: Compare the available assistant tool catalogue with the application and approved Spec 028 requirements, then test allowed and denied operations on isolated fixtures. Record unsupported new capabilities separately for owner approval.

## Edge Cases

- Authentication succeeds but profile, navigation or network recovery fails.
- A previously signed-in account is replaced, signed out, or restored in an embedded preview while older responses are still in flight.
- A private link is malformed, expired, opened by the wrong user, or resumed after email confirmation and onboarding.
- A message is persisted but its response or realtime event is lost; repeated identical messages remain distinguishable.
- Mobile keyboard behavior differs between a resizing layout viewport, a visual-only viewport and a native application.
- A client disconnects or misses realtime events; it must reconcile after reconnect instead of claiming uninterrupted updates.
- Provider configuration, payment readiness, role permissions, or deployment identity cannot be verified.

## Requirements

- **FR-001**: The supported sign-in and signup journeys MUST provide a success, failure or safe recovery state; an unsettled request on the active app page MUST expose still-working and recovery/check controls after 20 seconds without automatically repeating a possibly completed operation.
- **FR-002**: Safe, authorized post-authentication destinations and private invitations MUST survive the applicable sign-in, signup, confirmation and onboarding journey.
- **FR-003**: Authentication and invitation credentials MUST NOT appear in analytics, general logs or review evidence.
- **FR-004**: Embedded-preview account transitions MUST NOT restore or erase a newer session because an older response arrives late.
- **FR-005**: Session detail MUST distinguish inaccessible, missing and temporarily unavailable data without relaxing role or privacy controls.
- **FR-006**: Session chat MUST expose truthful delivery state for successful, rejected, failed, delayed and uncertain sends and retries.
- **FR-007**: The shared mobile form and chat controls MUST remain usable and correctly positioned when the keyboard opens, closes or changes focus.
- **FR-008**: Authorized session and store actions exposed through the app and assistant MUST use the same permission and business rules; missing or unverified parity MUST be recorded.
- **FR-009**: Store checkout MUST preserve confirmed-payment authority, sandbox/live isolation, product restrictions and existing approved payment options.
- **FR-010**: Realtime views MUST recover truthfully after disconnect or missed events without exposing private data.
- **FR-011**: Existing Spec 028 work, pending migrations, free basic air-quality presentation and private/free worship features MUST be preserved and reconciled rather than duplicated.
- **FR-012**: Release claims MUST distinguish local, live-database, provider and deployed-browser evidence; unknown or unrun checks remain open.

For FR-008, the required parity audit covers these already requested actions:

- **Sessions:** discover and view permitted sessions; create, edit and cancel as an authorized host; join and leave; inspect or manage authorized rosters and lineups; obtain eligible share/review links; and handle applicable session-payment decisions with the correct role.
- **Store:** create an inactive product draft; edit title, description and price; manage permitted variants and media; preview and confirm publication or deactivation; and inspect or change per-product payment options with the required authorization and audit. Reconcile these with Spec 028 FR-028-023, FR-028-101 and FR-028-107.
- **Negative controls:** signed-out, unrelated-player and non-staff callers cannot obtain restricted data or execute privileged writes. Unsupported tools or operations must be surfaced as gaps rather than represented as working.

### Key Entities

- **Authentication journey**: a user's chosen sign-in method, confirmation state and safe intended destination.
- **Session and invitation**: a real event, its role-scoped participants and any access-limited invitation.
- **Chat message**: a user's message and its actual or uncertain delivery state.
- **Product and payment option**: real staff-managed catalog data and its permitted checkout methods.

## Success Criteria

- **SC-001**: Every required authentication and invitation acceptance case has an observed success or an explicit, recoverable failure in the release test matrix.
- **SC-002**: All tested chat failure and retry cases finish in a truthful state, with no duplicate saved message in the approved retry scenarios.
- **SC-003**: Required mobile keyboard cases have recorded viewport and action-bar measurements, no obscured required control, and no unaccounted gap over 8 CSS pixels between the bar and the usable keyboard edge. Record separately any system accessory area or safe-area inset. If the keyboard edge cannot be measured, the case remains blocked.
- **SC-004**: All mandatory role, realtime, store and assistant parity cases are passed or explicitly blocked with the missing evidence named.
- **SC-005**: The released source, database and deployed application are identified and verified separately; no production-ready claim is made for an unverified deployment.

## Assumptions

- Existing authentication, payment and role boundaries remain authoritative; no provider configuration is assumed healthy merely because code exists.
- The 8-pixel unexplained-gap threshold is an initial acceptance default; measured platform behavior may justify a documented revision during Phase A review.
- Existing Spec 028 Phase R rows remain open until their own evidence is complete.
- Basic air quality and worship information remain free; no new membership perk is built without owner approval.
- HitPay stays in sandbox until the owner separately authorizes live mode.
