# ILWIR Sports
## Spec Kit Executive Summary and Phase Roadmap

**Document ID:** ILWIR-SK-ROADMAP-20260901-01  
**Date:** 2026-09-01  
**Repository:** `D:\app\ilwirsports2\_codex_work\workspace-move-recovery`  
**Status:** Planning baseline  
**Implementation policy:** Every phase must have its own Spec Kit specification and verification gate.

## Executive Summary

ILWIR Sports is being developed as a connected sports platform rather than as separate club, league, and tournament screens. A player should be able to discover a club, join or create one, represent that club in Flex League or Team League competition, qualify for playoffs, and continue into tournaments without losing identity, permissions, payment state, or sporting history.

ILWIR staff remains the primary operator for official leagues, Team Leagues, tournaments, corrections, scheduling, payments, notifications, and audit control. Community organizers may be supported later through bounded permissions, but they must not bypass ILWIR staff governance.

The immediate problem is not only missing UI. The platform needs a traceable product model connecting:

- clubs and club membership;
- player identity and club affiliation;
- Flex League divisions, ratings, seasons, and playoffs;
- Team League teams, sport-specific roster sizes, fixtures, and standings;
- tournaments and automatically qualified participants;
- ILWIR platform memberships and optional club memberships;
- staff operations, payments, notifications, disputes, and audit history.

The implementation will use Spec Kit's spec-driven workflow. Large areas will be split into independently deliverable phases. Each phase will produce a `spec.md`, `plan.md`, `tasks.md`, tests, browser evidence where relevant, and a clear record of completed and uncompleted work.

The release standard is evidence-based. Passing local tests does not prove that production migrations, Supabase RLS, payments, FCM notifications, scheduled jobs, or live browser flows work. Those require separate verification.

## Product Principles

1. **One connected sports identity**

   A player's club, team, league, season, match, ranking, and tournament history should remain connected and understandable.

2. **Clubs are community-first**

   Basic club discovery, meeting people, sessions, and community participation should be free by default. Paid club membership is optional and must be clearly disclosed.

3. **ILWIR controls official competition**

   ILWIR staff owns official league and tournament operations, including corrections, cancellations, postponements, refunds, notifications, and audits.

4. **The UI explains the next action**

   Each screen should show status, what happens next, what the user receives, and why an action is unavailable.

5. **No silent data failure**

   Loading, unavailable, permission-denied, empty, and failed sections must be visually distinct. A failed read must never look like an empty result.

6. **Mobile-first luxury with operational clarity**

   The app should preserve the premium ILWIR visual language while remaining scannable, accessible, and reliable on small screens.

## Spec Kit Operating Model

The roadmap is the parent plan. Each phase below is an independent Spec Kit feature.

For every phase, use:

```text
/speckit.specify
/speckit.clarify
/speckit.plan
/speckit.checklist
/speckit.tasks
/speckit.analyze
/speckit.implement
/speckit.converge
```

The implementation agent must not mark a task complete until the code, tests, and required evidence exist. The coordinator must record:

- `DID:` what changed;
- `EVIDENCE:` commands, test results, screenshots, or database proof;
- `NOT DONE:` remaining gaps and unverified areas;
- `NEXT:` the next safe action.

## Phase Roadmap

### Phase 0: Spec Kit Bootstrap and Roadmap Governance

**Purpose:** Establish the planning system before further feature work.

**Scope:**

- verify or complete project Spec Kit scaffolding;
- confirm the project constitution;
- create the phase roadmap;
- define naming and numbering conventions;
- define test, browser, migration, payment, and deployment gates;
- define how incomplete prior work is reconciled;
- record current dirty-worktree boundaries.

**Outputs:**

- roadmap document;
- confirmed constitution;
- phase dependency map;
- phase completion checklist;
- baseline audit of existing specs and uncommitted work.

**Exit gate:** The team can identify the active phase, its spec directory, its acceptance criteria, and its verification boundary.

### Phase 1: Club Foundation and Club Dashboard

**Purpose:** Make the club experience useful, accurate, and role-aware.

**User journeys:**

- discover clubs by sport, location, level, and availability;
- view a public club page;
- view a private club page with privacy-safe information;
- create a club;
- join a free club;
- request access to an invite-only club;
- recognize the owner correctly;
- enter the club room;
- manage the club;
- invite members;
- assign roles;
- publish announcements;
- create sessions;
- view members, rankings, competitions, and social links;
- handle empty, loading, failed, and unavailable sections.

**UI areas:**

- club hero and identity;
- owner/member action area;
- sessions;
- announcements;
- roster;
- rankings;
- competitions;
- social and community links;
- club room;
- management console.

**Exit gate:** Owners do not see `Join Free`; members and non-members see the correct privacy level; every visible section has tested states.

### Phase 2: Club Membership and Platform Entitlements

**Purpose:** Remove confusion between joining a club and subscribing to ILWIR.

**Scope:**

- Free, ILWIR+, Pro, and Elite platform tiers;
- club membership as a separate concept;
- free clubs by default;
- optional paid club membership;
- club limits by platform tier;
- payment recipient disclosure;
- platform fee disclosure;
- renewal and cancellation;
- refunds and failed payments;
- payment receipt and membership status;
- entitlement-aware UI.

**Key product rule:** No paid club flow should appear unless the club has explicitly configured a paid membership product.

**Exit gate:** Users can tell whether they are paying ILWIR or a club, what the payment unlocks, who receives it, and how to cancel or request a refund.

### Phase 3: Club-to-Flex League Representation

**Purpose:** Connect individual competition identity to a club without creating false affiliations.

**Scope:**

- singles and doubles registration;
- club selection;
- affiliation request and approval;
- independent-player fallback;
- club badge in profiles, standings, matches, and rankings;
- doubles partner identity;
- affiliation freeze when a season starts;
- approval and removal rules;
- staff correction path;
- privacy-safe public representation.

**Exit gate:** Every Flex player is clearly shown as representing an approved club or as independent, and staff can correct an incorrect affiliation with an audit record.

### Phase 4: Club-to-Team League and Team HQ

**Purpose:** Connect clubs to sport-specific teams and fixed-season competition.

**Scope:**

- create a team from an existing club;
- manually register a team;
- suggest eligible existing teams automatically;
- football 11v11;
- futsal 5v5;
- sport-specific roster-size rules;
- captain, manager, and player roles;
- invitations and roster approval;
- roster locking;
- team withdrawal and replacement;
- team fees and payment state;
- club identity on the team page;
- team page linked back to the club;
- team HQ for fixtures, roster, standings, and notices.

**Exit gate:** A club can form a valid team for its sport, register it, complete its roster, enter a Team League, and see the relationship reflected on both the club and team surfaces.

### Phase 5: Compete Hub

**Purpose:** Make the Compete tab the clear gateway into all competition journeys.

**Scope:**

- current competition status;
- next match and pending action;
- current division or team;
- current club;
- Flex Ladder gateway;
- Team League gateway;
- Tournament gateway;
- upcoming events;
- current season status;
- qualification status;
- correct sport-specific icons;
- empty states for users not yet competing;
- organizer actions only when authorized;
- ILWIR-managed competition messaging.

**Exit gate:** A user understands where to go, what they are currently in, and what action is required next without needing to interpret hidden navigation.

### Phase 6: League Seasons, Standings, Qualification, and Playoffs

**Purpose:** Define the complete lifecycle from season setup through playoff qualification.

**Scope:**

- league creation;
- season creation;
- registration and approval;
- divisions, groups, or pools;
- fixtures;
- match proposals where applicable;
- result submission and confirmation;
- standings and tie-breakers;
- season completion readiness;
- top-player or top-team qualification;
- premium playoff eligibility where defined;
- playoff tournament creation;
- seeding;
- captain notifications;
- duplicate-generation protection;
- date-triggered automation decision;
- staff-triggered fallback.

**Required decision:** Specify whether season completion is triggered by a scheduled backend job, an ILWIR staff action, or both with idempotent protection.

**Exit gate:** Closing a valid season produces the correct qualified participants, playoff structure, notifications, and audit trail exactly once.

### Phase 7: Tournaments

**Purpose:** Provide a reliable tournament experience for direct events and league-generated playoffs.

**Scope:**

- tournament creation;
- tournament format selection;
- direct registration;
- league playoff origin;
- club/team qualification;
- approval queue;
- bracket generation;
- seeding;
- match scheduling;
- live scores;
- score disputes;
- MVP voting;
- automatic progression;
- winners and honours;
- notifications;
- tournament history.

**Exit gate:** A tournament can be created, populated, played, scored, corrected, completed, and connected back to the originating league or club.

### Phase 8: ILWIR Staff Control Center

**Purpose:** Give ILWIR staff full operational control without making the interface confusing.

**Staff areas:**

- operations dashboard;
- league creation and editing;
- season controls;
- registration approvals;
- team and roster correction;
- club-link correction;
- fixture scheduling;
- postponement and cancellation;
- result voiding;
- force-confirm with reason;
- disputes;
- refunds;
- notifications;
- playoff management;
- archive controls;
- payment monitoring;
- audit log;
- security findings;
- staff permissions;
- organizer permissions.

**Safety requirements:** Every sensitive action requires confirmation, reason, affected records, staff identity, timestamp, audit entry, and notification impact.

**Exit gate:** Staff can recover from common operational failures without direct database edits, while every correction remains traceable.

### Phase 9: Notifications, Payments, Automation, and Reliability

**Purpose:** Connect the operational systems that make the product dependable.

**Scope:**

- FCM and in-app notifications;
- notification preferences;
- payment webhooks;
- receipts;
- refunds;
- renewal events;
- scheduled jobs;
- season-close automation;
- playoff generation;
- retries and idempotency;
- failed-event visibility;
- staff retry controls;
- observability and audit logging.

**Exit gate:** Important state changes are delivered, retried safely, visible when they fail, and recoverable by staff.

### Phase 10: Cross-App QA, Security, Accessibility, and Release

**Purpose:** Prove the connected product works beyond local source tests.

**Scope:**

- TypeScript and lint verification;
- unit and integration tests;
- route and permission tests;
- Supabase RLS verification;
- migration application proof;
- payment sandbox flows;
- FCM verification;
- mobile and desktop browser testing;
- accessibility review;
- loading and failure-state review;
- SEO and public club surfaces;
- TestSprite journeys;
- production deployment verification;
- rollback readiness.

**Exit gate:** The release has separate evidence for local behavior, deployed behavior, database state, browser behavior, payment behavior, and notification behavior.

## Dependency Order

```text
Phase 0
  -> Phase 1
  -> Phase 2
  -> Phase 3
  -> Phase 4
  -> Phase 5
  -> Phase 6
  -> Phase 7
  -> Phase 8
  -> Phase 9
  -> Phase 10
```

Phases 3 and 4 may be developed in parallel only after Phase 1 establishes club identity and authority rules. Phase 6 depends on the data contracts from Flex and Team League. Phase 8 can begin its information architecture earlier, but operational actions must not be accepted as complete until the underlying league and tournament flows are proven.

## Current Starting Point

The existing `specs/club-page-rebuild/` directory is the candidate specification for Phase 1. It should be audited with Spec Kit before more implementation is claimed:

```text
/speckit.analyze
/speckit.converge
```

The repository currently contains uncommitted club, league, compete, test, and migration changes. Those changes must be reconciled against the Phase 1 specification before the next phase begins.

## Completion Vocabulary

- **VERIFIED:** Direct evidence exists for the stated behavior.
- **FIXED LOCALLY:** Source and local tests prove the behavior, but deployment proof is absent.
- **UNVERIFIED:** The behavior is described or partially implemented but lacks required evidence.
- **BLOCKED:** Work cannot proceed without a specific external decision, migration, credential, or environment change.
- **NOT DONE:** The requirement or evidence is still outstanding.

## Release Boundary

No phase is complete merely because a source file exists or local tests pass. Production database migrations, live RLS, real payment handling, FCM delivery, scheduled jobs, and deployed browser behavior must be reported separately.

## NOT DONE at Document Creation

- This document is a planning baseline, not an implementation approval.
- The Spec Kit project scaffolding still requires confirmation.
- Phase 1 has not yet passed a fresh Spec Kit analyze/converge review.
- Live production migrations and end-to-end production journeys remain separate verification work.
- No code, migration, deployment, payment, or notification changes were made while creating this document.
