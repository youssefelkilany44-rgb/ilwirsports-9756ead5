# Slice 2 + 3 — Tap checklist

Smoke-verify notification filtering, back-nav, and the new Club console
tabs after Slice 1/2/3 changes.

## Notifications filter (Slice 2)
1. Open `/notifications`.
2. Tap **All** → list shows every row.
3. Tap **Clubs** → only rows whose `type` is one of:
   `club_join_pending`, `club_approved`, `club_rejected`,
   `club_payment_due`, `payment_transferred`, `club_owner_transferred`.
4. Tap **Sessions** → only rows whose `type` starts with `session_`.
5. Tap **Other** → none of the above.
6. Unread badge in the tab bar updates when a row is tapped.

## Clubs list chips (Slice 2)
1. Open `/clubs`.
2. For a club without a league row → chip reads **"No league yet"**.
3. For a club where `reliability_pct` is `NULL` → chip reads **"New club"**.
4. For a populated club → chip reads `<n>% reliable`.

## Back-navigation (Slice 1)
1. `/chats` → tap a thread → header back arrow returns to `/chats` (not `/sessions`).
2. `/gallery` → header back returns to `/profile`.
3. `/gallery/<albumId>` → header back returns to `/gallery`.
4. Hard-refresh on `/dm/<userId>` → back falls back to `/chats`.
5. From a club page → `/clubs/<id>/manage` → back arrow in the console hero returns to `/clubs/<id>`.

## Club console — premium hero + tabs (Slice 3)
Open `/clubs/<clubId>/manage` as the club owner.

1. **Hero**: club banner/logo, name, sport · city, member count, "Owner console" gold pill, pending-payment badge (if any) all visible.
2. **Tabs row** shows: Members · Earnings · Create · Settings.
3. **Members tab** (default): fee plans list + paid memberships filter chips work; New plan editor opens; approve/reject buttons work; trigger fires `club_approved` / `club_rejected` for the applicant.
4. **Earnings tab**: shows This-period net, lifetime gross/fee/net, 12-month bar chart, commission info sheet, unbatched + pending-payout summary, link to `/me/organizing/payouts`.
5. **Create tab**: two cards. Tap **New tournament** → lands on `/tournaments/new?clubId=<id>` with the club pre-filled banner. Tap **New league** → lands on `/leagues/new?clubId=<id>` with the same.
6. **Settings tab**: read-only club profile (Name, Slug, Sport, City, Visibility), notification info, link to `/clubs/<id>` for edits.

## Trigger smoke (DB)
1. `INSERT` a `club_memberships` row with `status='pending'` → owner sees a
   `club_join_pending` notification.
2. `UPDATE` that row to `status='active'` → applicant sees `club_approved`.
3. `UPDATE` to `status='rejected'` → applicant sees `club_rejected`.
4. `UPDATE organizer_payouts SET status='paid'` → organizer sees
   `payment_transferred`.
5. `UPDATE club_memberships SET expires_at = now() + interval '3 days'`
   → member sees `club_payment_due` (debounced to once per 3 days).
