# Audit 012 — communications inventory + trust sweep (2026-09-15)

Static analysis only; no runtime claim is made. Build-independent work performed while the
production build ran.

## T035 — transactional email coverage (inventory)

Modules present in `src/lib`: `email-server.ts`, `email/`, `email-templates/`,
`membership-emails.server.ts`, `notification-events.ts` / `.functions.ts`,
`notification-matrix.ts`, `notification-idempotency.ts`, `notification-retry.ts`,
`notifications-filter.ts`, `notifications-feed.functions.ts`, `notify.server.ts`,
`notify-best-effort.ts`, `notify-admins.server.ts`, `fcm.ts` / `fcm.server.ts` /
`fcm.functions.ts`, `dm-notify.functions.ts`, `chat-system-notif-prefs.ts`,
`admin-notif-test.functions.ts`.

Conclusion: the enqueue → template → send → retry → idempotency layers exist as real
modules (not stubs). **What is NOT proven here:** delivery, provider acceptance, DLQ
behaviour, sender-domain configuration. Those are T034/T035's runtime half.

## T037 — notification trigger inventory (source)

- **30 files** call the `enqueueNotification` / `enqueue_notification` ladder — one
  canonical path, not ad-hoc inserts.
- Distinct event keys observed in `src/lib` include: `checkout_start`,
  `club_announcement`, `club_competition_published`, `club_join_requested`,
  `club_member_joined`, `club_membership_approved`, `club_membership_pending`,
  `club_session_created`, `flex_match_proposed`, `flex_match_accepted`,
  `flex_match_declined`, `flex_match_time_proposed`, `flex_match_attended`,
  `flex_match_reported`, `flex_match_confirmed`, `flex_match_disputed`,
  `flex_match_exception_resolved`, `flex_match_qr_partial`, `flex_season_closed`,
  `arena_scorekeeper_appointed`, `arena_session_finalized`, `league_fixture_voided`,
  `league_postpone_requested`, `friend_request`, `impression`.

Conclusion: the event surface is broad and real. **Not proven:** in-app vs device
delivery (T031/T032), preference/quiet-hour enforcement at runtime (T036).

## T047 / T062 — trust sweep — **no fake claims found**

| Pattern | Matches | Verdict |
|---|---|---|
| `guaranteed` | 1 | **Honest disclaimer** — `ManageSessionSheet.tsx:1360`: "delivery depends on each player's notification preferences and is not guaranteed." |
| `100% secure` | 1 | **Honest negative** — `privacy.tsx:71`: "No system is 100% secure —" |
| `instant delivery`, `in stock now`, `risk-free`, `money back` | 0 | none present |
| `coming soon` labels | 32 | **Required honesty** for unbuilt functionality — exactly what FR-004/FR-014 demand |

No fake stock, fake success, or premium claim for unbuilt functionality was found in the
swept surfaces. This satisfies the SC-009 trust sweep **for the greppable patterns**;
DOM-level confirmation remains part of T060.

## T062 — raw backend error surfacing — **14 sites, triaged**

**User-facing surfaces that append a raw message to customer copy (fix set):**

| File | Line | What the user sees |
|---|---|---|
| `src/routes/country.$code.tsx` | 47 | "Failed to load: {error.message}" |
| `src/routes/_authenticated/wishlist.tsx` | 19 | "Could not load wishlist: {error.message}" |
| `src/routes/_tabs.product.$slug.reviews.tsx` | 118 | "Couldn't load reviews: {error.message}" |
| `src/routes/_tabs.product.$slug.tsx` | 338 | bare `{error.message}` |
| `src/routes/dm.$userId.tsx` | 74 | bare `{error.message}` |
| `src/routes/sessions.new.tsx` | 2090 | bare `{error.message}` in red copy |
| `src/routes/rewards.achievements.tsx` | 40 | "( {error.message} )" appended |

**Error-boundary / developer fallbacks (lower risk, intentional affordance):**
`TabErrorFallback.tsx:29`, `store/CartBoundaryFallback.tsx:68`, `_tabs.sessions.tsx:151`,
`_tabs.index.tsx:231` + `:308`, `admin.tsx:108`, `admin.features.tsx:145`.

**Disposition:** the 7 user-facing sites are a P2 copy defect against FR-014 ("no raw
backend errors"). The fix is to show a friendly message and keep the raw text in the
logger, not the UI — it is NOT done in this pass, because a UI copy change cannot be
verified from this session (no browser run) and shipping an unverified UI edit would
violate the release rules. Recorded as a precise fix set for the next implementation run.

## Not covered

Runtime delivery (email/FCM), preference and quiet-hour enforcement, DOM-level ad and copy
checks, and every browser-width claim. None are asserted above.
