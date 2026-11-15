# Spec036 R167 — authenticated personal review crash / production client errors

## Evidence, 16 Nov 2026 MYT (read-only)

- Live screenshot shows route error boundary with `own_review_unavailable` instead of a recap.
- Sanitized public.client_errors since 2026-11-15 16:00 UTC: 12 aggregated recap-router hits of `own_review_unavailable`, 10 recap query-cache hits, 2 article query-cache hits, and 43 h3 swallowed SSR HTTPError hits on homepage (last at 20:21 UTC; investigate independently). These are occurrence counters, **not distinct people** and some reflect one incident through more than one reporter.
- Source failure: `getOwnSessionReview` used `context.supabase.from("session_reviews").select(...)`, followed by `throw new Error("own_review_unavailable")`. Production grants `has_table_privilege('authenticated','session_reviews','SELECT')=false` and likewise for anon. RLS own/public/staff policies do **not** substitute for table GRANTs; 42501 is expected.
- The real five-star member review was recorded, public consent true, status pending, QR verified=false. Do not use this crash as evidence of missing review, approve it automatically, or mark attendance.

## Fix scope

- [x] Server-only helper `readOwnReviewScoped` selects only four noncontact fields through the service-role client, scoped to authenticated `context.userId`, exact session and nondeleted latest review. The trusted client remains strictly server-only; never grant browser SELECT.
- [x] `getOwnSessionReview` retains `requireSupabaseAuth` and UUID validation, returns found / none / unavailable instead of ever throwing optional status errors.
- [x] `OwnSessionReview` absorbs thrown network/auth revalidation failures, shows inline retry for unavailable status, and does not affect parent page or public content. It shows accurate pending review stars and explicitly distinguishes non-QR verified from attendance.
- [x] Focused unit tests 5/5, including scope, private fields never returned, permission denied/network fail closed, server boundary and UI error containment. Additional R164/R166 tests 26/26 passed.
- [ ] Full protected pre-push guard, code review, GitHub PR merge, exact Lovable source import/publish, live signed-in 375/505 QA and new error-rate check.
- [ ] Separate source trace for 43 older homepage h3 SSR errors. Do not claim every customer error fixed without current production evidence.
- [ ] Existing genuine pending review must be approved through proper staff moderation only after content + consent review. No QR proof fabricated; automatic broadcast of approved content requires deployed R166 (already migrated with 2 functions/3 triggers) and live WebSocket receipt QA.

## Safety

No DB table privilege broadening, no altered review content, no media relocation, no session/payment/XP changes. The optional status check is authenticated and fail-closed.
