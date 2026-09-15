# Release Readiness Checklist: 012 Final Release Convergence

**Purpose:** Release-quality gates the implementation agent must EARN with evidence.
A checked box without pasted proof is a fabricated claim.
**Created:** 2026-09-15 · **Feature:** [`../spec.md`](../spec.md) · **Tasks:** [`../tasks.md`](../tasks.md)

## Money truth

- [ ] Store journey screen-to-screen green at 320/375/430 (store → PDP → cart → promo → shipping → checkout)
- [ ] HitPay sandbox: fresh order reaches `paid` via webhook only (SC-002)
- [ ] Webhook replay / forged / mismatch all rejected (SC-002)
- [ ] Pending and failed payment paths truthful in UI
- [ ] Refund: exactly-once restock under atomic lock; no false success; audit rows written
- [ ] Live: `authenticated` EXECUTE on `restock_order_items` = false (SC-003)
- [ ] Membership entitlement: activates from webhook, survives reload, absent pre-payment
- [ ] Unbuilt perks hidden or COMING SOON; zero fake premium claims (SC-009)

## Security / permissions

- [ ] Live: anon + authenticated cannot SELECT `sessions.qr_token` (SC-003)
- [ ] `join_session` no longer references `gender_restriction` (live)
- [ ] `attended_at` server-stamped; raw host writes fail; QR stampers work
- [ ] XP trigger requires verified attendance; boosts additive post-payment only
- [ ] RLS regressions + public catalogue boundary + commerce precheck green
- [ ] No widened client selects on revoked columns (Principle III)
- [ ] No secrets, PII or banking values printed anywhere in evidence

## Data integrity

- [ ] Migration contracts green (owner SQL order OG-1 with postchecks)
- [ ] Six migration history rows present after OG-1 (or gate recorded)
- [ ] Idempotency: webhook, join, refund, email-send all exactly-once
- [ ] No forward-only migration violated; no destructive SQL from any agent

## Notifications

- [ ] IN_APP proven (bell, badge, unread, list, mark-read) — separate evidence
- [ ] OUT_OF_APP_DEVICE_PUSH proven on device (OG-3) — or EXTERNAL-BLOCKED recorded
- [ ] Token registration / rotation / invalid-cleanup verified
- [ ] Preference filtering + quiet hours + dedupe verified
- [ ] Notification-open navigation lands correct screen, auth-aware
- [ ] Realtime hub invariant: N mounts → 1 channel; no new per-card channels

## Email

- [ ] Three transactional classes delivered to test inbox (SC-005)
- [ ] Retry produces zero duplicates
- [ ] DLQ raises admin alert
- [ ] Sender-domain + idempotency-reuse failures closed (code side)
- [ ] Zero sends to real customers during QA

## Competition journeys

- [ ] Flex: register → challenge → accept → schedule → attendance → score → dispute → rating → history → ranking
- [ ] Rating history: Pro/Elite full; Free/Plus truthful teaser; unresolved fails closed
- [ ] Team league on `league_*` only; obsolete scaffolding absent (negative control)
- [ ] Team league journey steps evidenced; unbuilt steps COMING SOON
- [ ] Clubs/chat journey incl. moderation; caller-scoped reads preserved
- [ ] Tournament: entry → bracket → result → dispute → advance → standings

## Mobile UX / accessibility

- [ ] Six widths (320/360/375/390/430/768) audited; zero open P0/P1 (SC-007)
- [ ] Every state exists: loading / empty / error / success / offline / retry / restricted
- [ ] No button behind bottom nav; no sticky-price duplication; no dead buttons
- [ ] Touch targets ≥ 44px; safe areas; keyboard behavior
- [ ] Dark + RTL correct on changed surfaces; reduced-motion safe
- [ ] No raw backend errors; honest trust/payment copy

## Realtime

- [ ] Hub reconnect resyncs once; CLOSED-event storm stays fixed
- [ ] Chat/DM channels remain their own domain (not merged into hub)

## Release readiness

- [ ] `tsc` 0 errors · full unit 0 failures · build exit 0 · `git diff --check` clean
- [ ] Payment suites green (flake root-caused or documented)
- [ ] Browser critical journeys green or explicitly externally blocked (OG-7)
- [ ] `main` integrated pre-merge; no force anywhere
- [ ] `LOCAL_MAIN_SHA == REMOTE_MAIN_SHA` (SC-008)
- [ ] Lovable reported commit verified separately; production domain `version.json` verified separately
- [ ] Publish NOT triggered (OG-4); live HitPay NOT enabled (OG-5)
- [ ] Final report template complete with mandatory NOT DONE / UNVERIFIED prefixes
