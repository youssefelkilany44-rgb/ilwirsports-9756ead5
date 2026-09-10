# ILWIR Club Model Decisions

**Recorded:** 2026-08-31
**Canonical implementation spec:** `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\specs\club-model\spec.md`

## Durable facts

- `clubs.listing_kind` only stores `community` and `directory`; legacy `NULL` is treated as directory. There is no persisted Public Hub or Paid Organizer Club type.
- A directory row is an indexable/public hub surface, not a member-led community club. Its historical seed owner must never be displayed as a real owner/captain/admin.
- A Public Hub is currently a derived directory-hub presentation: free join, no paid door, no fake owner. It cannot be independently created or queried until a future schema discriminator exists.
- A Community Club is `listing_kind='community'`; its admission uses `join_policy`: open, request, closed. Request admission is backed by `club_join_requests` and `approve_club_join_request(...)`.
- A Paid Organizer Club is currently a derived community-plus-active-positive-plan presentation, not a stored type. Prices/payment entry points are forbidden for directory/public hub presentations.
- Detail CTA labels are fixed: `Enter club room`, `Closed`, `Requested`, `View membership`, `Request to join`, `Join free`.
- `club_membership_plans` stores name, description, fee_cents, currency, period, active state. `club_memberships` stores lifecycle/payment references. Renewal terms, active cancellation policy, refund policy, money recipient, and ILWIR platform fee are not stored disclosure sources and must not be claimed.
- `club_rankings` supports only points, wins, losses, and MVP count; it is not a payment, verification, owner, or official-ranking signal.

## Product decisions still required

1. Persist a separate Public Hub type or keep it as the directory-hub presentation.
2. Persist a Paid Organizer Club type or retain derived community-plus-plan behaviour.
3. Decide whether paid plans are optional support memberships or may gate ordinary club entry.
4. Provide approved disclosure sources for renewal, cancellation, refund, recipient, and platform-fee terms.
5. Decide whether the database should prevent plan rows on directory hubs.
