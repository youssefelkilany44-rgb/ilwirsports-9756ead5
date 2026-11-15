# Spec036 R166 — Public recap/article sync without manual refresh

Derived follow-up to R164 review/gallery annotations. Does not repeat the R164 signed media, moderation or article slug changes.

## Root cause: read-only live production evidence, 16 November 2026 MYT

- The R164 frontend registered Postgres Changes listeners for session_reviews, gallery_albums, gallery_items. None were in supabase_realtime's publication. Only session_mvp_votes was.
- session_reviews table SELECT privileges are revoked from both anon and authenticated despite review-level RLS. Adding the table to raw Postgres Changes and granting SELECT would expand access to sensitive review columns. Gallery tables are authenticated-only and would miss guests.
- Supabase recommends Broadcast for security/scalability. Database realtime.send can publish to a public session topic with payload containing only {version:1}. No review text, author, rating, hashes, media URL or XP.

## R166 solution and acceptance

- [x] Forward-only lock-limited SQL migration: notify topic ilwir-public-session:<UUID> after visible consented review transitions and public album/item changes, including visibility revocation. Check that session visibility is public before notifying. No pending-review or private-session broadcasts. On failed Realtime delivery, the originating review/media write remains successful.
- [x] Replace inert Postgres Changes listener with a public Broadcast invalidate/refetch, while keeping existing protected server readers as the only data source. Reconcile after subscription/focus/online/visibility and poll every 20s in visible tabs as fallback. Throttle user-injected public channel refreshes to once per two seconds.
- [x] Disposable PGlite integration tests for pending reviews, approved review visibility/revocation, private sessions, gallery public/private changes. React hook tests validate broadcast subscription, invalidation throttle and teardown.
- [ ] Full protected guard, PR merge, exact Lovable import, deploy, guarded rollback-only DDL preflight, apply migration once, actual live WebSocket broadcast frame and automatic browser refetch.
- [ ] Authenticated owner review moderation, physical device video upload, QR attendance and MVP reward settlement remain separate acceptance items.

## Explicit security requirements

No GRANT SELECT on session_reviews; no ALTER PUBLICATION for review or gallery tables; no customer review/status/media/XP/vote mutation in R166. Public signals carry only a non-identifying version number. Review visibility remains status=visible plus consent_public. No claim of review approval based on submission or XP.
