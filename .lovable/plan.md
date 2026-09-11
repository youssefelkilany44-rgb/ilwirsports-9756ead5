# Commerce + Competition Release Convergence

## Goal
Complete and prove the four requested release lanes without redesigning already-converged surfaces or weakening payment and data security. Existing code, live schema, and regression tests remain authoritative; only observed gaps will be changed.

## Lane A — Money
- Preserve the existing server-authoritative product quote and member pricing path.
- Create a uniquely identified sandbox order and trace it through checkout creation, hosted HitPay request, public preview webhook, signature verification, exact reference/amount/currency matching, paid transition, payment audit/ledger, receipt, reload persistence, and duplicate-callback no-op behavior.
- Exercise membership transitions for Free→Plus, Free→Pro, Pro→Elite, renewal, failed renewal, grace/expiry, cancel-at-period-end, upgrade, and downgrade.
- Add or tighten regression coverage around any failed transition, with explicit checks that one activation creates one period and retries do not duplicate entitlement time.

## Lane B — Flex
- Use an existing approved QA Flex competition or create clearly classified QA data through the existing schema and workflows; do not fabricate production claims.
- Make guest discovery and detail explain format, rules, location, season dates, level/division, entry pricing, member savings, and standings without requiring sign-in.
- Prove the authenticated lifecycle from eligibility and authoritative registration price through payment/confirmation, placement, opponents, proposal/acceptance, scheduling, venue, reminder, result confirmation/dispute, ranking, playoffs, and season completion.
- Ensure every state communicates what happened, current status, and the next valid action, with distinct loading, empty, restricted, failure, and success states.

## Lane C — Team
- Use or create one clearly classified QA Team League using existing competition authority and permissions.
- Complete public league understanding, player team discovery/invite/request flows, captain registration/identity/roster/payment/operations, and staff approval/fixture/result/standings/playoff paths.
- Converge the existing admin creation flow into seven type-aware steps. Flex, Team, and Tournament selections show only fields supported by their current models.
- Verify publish visibility immediately for eligible users without widening private roster data.

## Lane D — Delivery
- Replace per-card `PremiumSessionCard` presence channels with a shared, reference-counted session-presence hub and prove many cards do not create many redundant channels.
- Verify FCM registration, foreground/background handling, persistence, retry/reconnect, reminder TTL, urgency, and collapse behavior. Record physical-device-only states as blocked unless genuine device evidence is available.
- Inspect the actual managed-email domain/provider state, route all customer categories through the premium ILWIR template shell, and send representative test messages only to an authorized test account.
- Test Store, Membership, Flex, Team, Admin, and payment surfaces at 320/360/375/390/430px for overflow, overlay collisions, 44px primary controls, and truthful interaction feedback.

## Convergence and Evidence
- Keep one writer for shared payment, competition, notification, and email authorities; parallel work is read-only analysis or isolated non-overlapping implementation.
- Apply schema changes only as forward migrations with grants, RLS, explicit function `search_path`, and least privilege. Use direct data operations only for QA fixtures.
- Run TypeScript, focused regressions, money, competition, notification/realtime/email suites, and fresh browser journeys against the preview and database.
- Reconcile specs 001–011 row-by-row without mass-checking; update the final convergence ledger, release pointer/state, QA matrix, roadmap, and handoff with evidence.
- Do not publish without explicit publish authorization. Report source SHA, dirty files, migrations, database changes, published SHA if independently proven, and at most three unavoidable owner actions.

## Technical Boundaries
- Payment success remains webhook/server-authoritative; return URLs never fulfill purchases.
- HitPay remains sandbox; HMAC uses timing-safe comparison and duplicate callbacks remain idempotent.
- Public competition reads use narrow projections; private profiles, roster data, and roles remain protected.
- Bell/history remains the canonical notification record; realtime only accelerates refresh.
- No production/user data is invented or overwritten; QA records are unmistakably classified and reversible.
