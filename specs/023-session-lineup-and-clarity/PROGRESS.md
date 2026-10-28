# Spec 023 progress (shared by PC and cloud workers; append rows, never delete)

Start: main = c31765339 + docs commit (articles, skills, cloud guide), 2026-10-26.

| Task | Status | SHA | Tests | Notes |
|---|---|---|---|---|
| T01 | DONE | e86e917d9 | 023-route-contract.test.ts: 1 passed | Red: found check-in nested under SessionsSessionIdRoute; negative control re-parented check-in and failed as expected. Public paths preserved. |
| T02 | DONE | 01f065045 | 023-query-never-undefined.test.ts: 3 passed | Grep found only this queryFn returning undefined. Red: helper missing; negative control returned undefined and failed. TSC attempt hung; retry at final gate. |
| T03 | DONE | 15088e934 | 023-slug-review-route.test.tsx: 3 passed; 022-rv-review-route-submit.test.tsx: 6 passed; 022-rv-review-link.test.ts: 7 passed | Red: new route module unresolved. Negative control returned no session ID and failed. Regenerated root route `/session/$slug/review`; updated the two existing test imports after the route file move. |
| T04 | DONE | 44bd45d63 | 023-mcp-review-links.test.ts: 5 passed; 022-rv-review-link.test.ts: 7 passed; 022-rv-mcp-content.test.ts: 7 passed | Red: original-ID behavior failed slug assertions; negative control forced ID URLs and failed 2 slug assertions. Counts only visible, public, attendance-verified reviews and reuses recap index threshold. TSC stalled with no Node process; retry at final gate. |
| T05 | PARTIAL | 57167a9ed | 023-ended-session-state.test.tsx: 4 passed | Red: ended page showed both prayer reminder copy blocks; negative control restored unconditional forecast and failed the ended-state assertion. Hides kickoff weather/prayer content, weather warning and empty-mosque messages; preserves review block and explicitly enabled AI calls. UNCLEAR: global SiteFooterLinks renders 19 real links and its source requires sitewide SEO coverage, so it was kept; the task calls the Explore wrapper an empty gap. TSC retry at final gate. |
| T22 | DONE | 1a8467660 | 023-session-articles.pglite.test.ts: 3 passed | Red: migration file missing. Negative control without the unique index failed only the duplicate-session assertion. Migration re-applies cleanly; duplicate links rejected; deleting a session nulls session_id; anon insert denied by unchanged article grants/RLS. |
| T23 | PARTIAL | 93d12834c | 023-session-article-pure.test.ts: 4 passed | Red: facts/template/gates modules unresolved before implementation; negative control disabled the slop detector and failed the delve assertion, then restoration passed all tests. Facts omit attendee/reviewer identities and contact fields; visible consented reviews are aggregated only. UNCLEAR: FR-021 requests a public host display name while the T23 shorthand says no names; retained only the public host display label, no attendee identities. UNCLEAR: the required formations.ts belongs to T07 and is absent; the formation guide remains optional and must be connected after T07 before T23 is complete. Final TSC pending. |

## Baseline before T01 — 2026-10-26

Ran each matching src/test session, join, checkin, review, and payment test file as its own Vitest invocation using Node 22.22.2-6. The requested D:/tmp-claude temp path caused EPERM before assertions; successful runs used ignored node_modules/.cache/spec023-temp. Total: 147 files; 142 exited 0, 5 failed.

| Test file | Baseline result |
|---|---|
| src/test/015-join-errors.test.ts | Tests  7 passed (7) |
| src/test/015-session-hooks.test.ts | Tests  17 passed (17) |
| src/test/015-session-registry.test.ts | Tests  12 passed (12) |
| src/test/015-session-ux.test.tsx | Tests  11 passed (11) |
| src/test/021-d5-session-state-machine.pglite.test.ts | Tests  25 passed (25) |
| src/test/021-sessions-radius-contract.test.ts | Tests  6 passed (6) |
| src/test/021-sessions-radius-races.test.ts | Tests  7 passed (7) |
| src/test/021-sessions-radius-recovery.test.ts | Tests  6 passed (6) |
| src/test/021-ver-sessions-access.test.ts | Tests  16 passed (16) |
| src/test/021-ver-sessions-host-actions-sql.test.ts | Tests  9 passed (9) |
| src/test/021-ver-sessions-join-sql.test.ts | Tests  15 passed / 1 todo (16) |
| src/test/021-ver-sessions-lifecycle.test.ts | Tests  5 passed (5) |
| src/test/021-ver-sessions-lock-direct-update.test.ts | Tests  2 passed (2) |
| src/test/021-ver-sessions-mcp-join.test.ts | Tests  6 passed (6) |
| src/test/021-ver-sessions-privacy-qr-sql.test.ts | Tests  8 passed (8) |
| src/test/021-ver-sessions-share-identity.test.ts | Tests  5 passed / 2 todo (7) |
| src/test/021-ver-sessions-waitlist-sql.test.ts | Tests  12 passed / 1 todo (13) |
| src/test/022-ad-review-mode.test.ts | Tests  4 passed (4) |
| src/test/022-adm-sessions.test.tsx | Tests  12 passed (12) |
| src/test/022-c-public-review-list.test.ts | Tests  5 passed (5) |
| src/test/022-c3-f-reviews-moderate.test.ts | Tests  10 passed (10) |
| src/test/022-c3-f-standings-review.test.ts | Tests  6 passed (6) |
| src/test/022-mcp-admin-payments.test.ts | Tests  11 passed (11) |
| src/test/022-mcp-admin-sessions.test.ts | Tests  11 passed (11) |
| src/test/022-mcp-host-create-session-confirm.test.ts | Tests  2 passed (2) |
| src/test/022-rv-admin-reviews.test.tsx | Tests  6 passed (6) |
| src/test/022-rv-guest-reviews.pglite.test.ts | Tests  11 passed (11) |
| src/test/022-rv-review-link.test.ts | Tests  7 passed (7) |
| src/test/022-rv-review-moderation.pglite.test.ts | Tests  9 passed (9) |
| src/test/022-rv-review-photos-gallery.test.ts | Tests  4 passed (4) |
| src/test/022-rv-review-route-submit.test.tsx | Tests  6 passed (6) |
| src/test/022-rv-review-ui-kinds.test.tsx | Tests  5 passed (5) |
| src/test/022-rv-review-ui.test.tsx | Tests  18 passed (18) |
| src/test/022-rv-review-xp.pglite.test.ts | Tests  3 passed (3) |
| src/test/022-rv-session-reviews.pglite.test.ts | Tests  36 passed (36) |
| src/test/022-s-preview-empty.test.tsx | Tests  2 passed (2) |
| src/test/022-se-session-indexing.test.ts | Tests  5 passed (5) |
| src/test/022-se-sessions-filter-perf.test.tsx | Tests  23 passed (23) |
| src/test/022-sm-session-mcp-matrix.test.ts | Tests  16 passed (16) |
| src/test/admin-payment-server-boundary.test.ts | Tests  8 passed (8) |
| src/test/cart-digital-preview-no-shipping.test.ts | Tests  8 passed (8) |
| src/test/catalog-sql-supersession.test.ts | Tests  1 failed / 2 passed (3) |
| src/test/club-fee-payment-rail.test.ts | Tests  5 passed (5) |
| src/test/club-join-requests-fk.test.ts | Tests  3 passed (3) |
| src/test/club-join-requests.test.ts | Tests  30 passed (30) |
| src/test/club-limit-and-free-join.test.ts | Tests  13 passed (13) |
| src/test/club-session-bell-inbox.test.tsx | Tests  2 passed (2) |
| src/test/club-session-journey-t011-t012.test.ts | Tests  2 passed (2) |
| src/test/commerce-payment.test.ts | Tests  16 passed (16) |
| src/test/conv-b-auth-session-regressions.test.ts | Tests  42 passed (42) |
| src/test/friendly-join-error.test.ts | Tests  2 passed (2) |
| src/test/guest-checkout-payment-resume.test.tsx | Tests  4 passed (4) |
| src/test/join-phone-inline-017.test.ts | Tests  10 passed (10) |
| src/test/join-session-current-schema-regression.test.ts | Tests  14 passed (14) |
| src/test/live-join-session-slug-regression.test.ts | Tests  6 passed (6) |
| src/test/manual-payment-approval-guard.test.ts | Tests  9 passed (9) |
| src/test/manual-payment-funnel-parity.test.ts | Tests  2 passed (2) |
| src/test/mcp-feed-preview-diff-ids.test.ts | Tests  3 passed (3) |
| src/test/mcp-guided-session-017.test.ts | Tests  10 passed (10) |
| src/test/mcp-sessions-fixes-1008.test.ts | Tests  25 passed (25) |
| src/test/no-raw-auth-getsession.test.ts | Tests  1 passed (1) |
| src/test/oauth-callback-session.test.ts | Tests  3 passed (3) |
| src/test/payment-mode.test.ts | Tests  17 passed (17) |
| src/test/payment-notice-idempotent.test.ts | Tests  4 passed (4) |
| src/test/payment-suspicious.test.ts | Tests  4 passed (4) |
| src/test/payments-console-no-duplicates.test.ts | Tests  3 passed (3) |
| src/test/payments-fixes-1008.test.ts | Tests  11 passed (11) |
| src/test/payments-needs-review.test.tsx | Tests  3 passed (3) |
| src/test/payments-optimistic.test.tsx | Tests  4 passed (4) |
| src/test/pdp-preview-parity.test.tsx | Tests  3 failed / 3 passed (6) |
| src/test/personalization-draft-session.test.ts | Tests  10 passed (10) |
| src/test/phase-c-payer-payment-rpcs.test.ts | Tests  23 passed (23) |
| src/test/phase-c-payment-rpc-wrapper.test.ts | Tests  24 passed (24) |
| src/test/premium-session-card-realtime-cleanup.test.tsx | Tests  2 passed (2) |
| src/test/preview-auth-storage-race.test.ts | Tests  5 passed (5) |
| src/test/public-session-share-privacy.test.ts | Tests  2 passed (2) |
| src/test/receipt-badge-needs-review.test.ts | Tests  3 passed (3) |
| src/test/release-payment-boundaries.test.ts | Tests  1 failed / 7 passed (8) |
| src/test/rls-payments-invites-scope.test.ts | Tests  15 passed (15) |
| src/test/rls-session-chat-lifecycle.test.ts | FAILED:  FAIL  /unit/ src/test/rls-session-chat-lifecycle.test.ts [ src/test/rls-session-chat-lifecycle.test.ts ] / Error: Hook timed out in 10000ms. |
| src/test/routes-sessions-search.test.ts | Tests  6 passed (6) |
| src/test/session-access-approval.test.ts | Tests  8 passed (8) |
| src/test/session-access-authorization.test.ts | Tests  8 passed (8) |
| src/test/session-access-gate.test.ts | Tests  13 passed (13) |
| src/test/session-access-realtime.test.tsx | 0 passed; 1 skipped (exit 0) |
| src/test/session-access.test.ts | Tests  11 passed (11) |
| src/test/session-ask-ilwir-contract.test.ts | Tests  5 passed (5) |
| src/test/session-auth-wall.test.ts | Tests  9 passed (9) |
| src/test/session-auto-broadcast-tier.test.ts | Tests  13 passed (13) |
| src/test/session-broadcast-frequency-cap.test.ts | Tests  7 passed (7) |
| src/test/session-capacity-hub-idempotency.test.ts | Tests  5 passed (5) |
| src/test/session-capacity-hub.test.ts | Tests  5 passed (5) |
| src/test/session-chat-lifecycle-single-source.test.ts | Tests  5 passed (5) |
| src/test/session-chat-rls-narrow.test.ts | Tests  5 passed (5) |
| src/test/session-cohost.test.ts | Tests  7 passed (7) |
| src/test/session-core-contract.test.ts | Tests  9 passed (9) |
| src/test/session-creation-full-matrix.test.ts | Tests  18 passed (18) |
| src/test/session-detail-cta.test.tsx | 0 passed; 4 skipped (exit 0) |
| src/test/session-detail-hook-order.test.tsx | 0 passed; 2 skipped (exit 0) |
| src/test/session-detail-payment-qr-access.test.ts | Tests  7 passed (7) |
| src/test/session-detail-projection-postgres.test.ts | 0 passed; 6 skipped (exit 0) |
| src/test/session-detail-skeleton-no-spinner.test.ts | Tests  3 passed (3) |
| src/test/session-detail-state.test.ts | Tests  18 passed (18) |
| src/test/session-direct-join-cta.test.ts | Tests  5 passed (5) |
| src/test/session-dm-history.test.ts | Tests  5 passed (5) |
| src/test/session-dm-inbox.test.ts | Tests  19 passed (19) |
| src/test/session-gender-chip.test.tsx | Tests  7 passed (7) |
| src/test/session-grant-boundary.test.ts | Tests  1 failed / 5 passed (6) |
| src/test/session-invite-flows.test.tsx | 0 passed; 8 skipped (exit 0) |
| src/test/session-invite-revoke-flows.test.tsx | 0 passed; 5 skipped (exit 0) |
| src/test/session-invite-rules.test.ts | Tests  13 passed (13) |
| src/test/session-lock-copy.test.ts | Tests  15 passed (15) |
| src/test/session-lock-propagation.test.ts | Tests  12 passed (12) |
| src/test/session-lock-ui-parity.test.ts | Tests  3 passed (3) |
| src/test/session-mcp-join-contract.test.ts | Tests  6 passed (6) |
| src/test/session-notification-best-effort.test.ts | Tests  2 passed (2) |
| src/test/session-occupancy-pglite.test.ts | Tests  5 passed (5) |
| src/test/session-occupancy.test.ts | Tests  9 passed (9) |
| src/test/session-participation-occupancy.test.tsx | Tests  3 passed (3) |
| src/test/session-payment-rules.test.ts | Tests  26 passed (26) |
| src/test/session-play-format-chip.test.tsx | Tests  14 passed (14) |
| src/test/session-position-balancer-wire.test.ts | Tests  12 passed (12) |
| src/test/session-query-actor.test.ts | Tests  6 passed (6) |
| src/test/session-recovery-copy.test.ts | Tests  8 passed (8) |
| src/test/session-reminder-and-audit.test.ts | Tests  4 passed (4) |
| src/test/session-share-facts.test.ts | Tests  14 passed (14) |
| src/test/session-signal-status.test.ts | Tests  8 passed (8) |
| src/test/session-state-guarantees.test.tsx | Tests  12 passed (12) |
| src/test/session-timezone-malaysia.test.ts | Tests  5 passed (5) |
| src/test/session-unlock-matrix.test.ts | 0 passed; 12 skipped (exit 0) |
| src/test/session-waitlist-wire.test.ts | Tests  12 passed (12) |
| src/test/session3-team-registration-integrity.test.ts | Tests  3 passed (3) |
| src/test/session4-attendance-trust-boundary.test.ts | Tests  11 passed (11) |
| src/test/sessions-authorized-qr-path-postgres.test.ts | 0 passed; 5 skipped (exit 0) |
| src/test/sessions-cancel-waitlist-integrity.test.ts | Tests  18 passed (18) |
| src/test/sessions-discovery-loading-not-empty.test.ts | Tests  4 passed (4) |
| src/test/sessions-effective-privilege-postgres.test.ts | 0 passed; 7 skipped (exit 0) |
| src/test/sessions-mine-redirect.test.ts | Tests  4 passed (4) |
| src/test/sessions-search-debounce.test.ts | Tests  4 passed (4) |
| src/test/sessions-single-filter-row.test.tsx | Tests  7 passed (7) |
| src/test/smart-session-card-realtime-cleanup.test.tsx | Tests  4 passed (4) |
| src/test/sponsors-preview-safety.test.ts | Tests  5 passed (5) |
| src/test/staff-action-preview.test.ts | Tests  2 passed (2) |
| src/test/store-preview-boundary.test.ts | Tests  8 passed (8) |
| src/test/store-preview-personalization.test.ts | Tests  5 passed (5) |
| src/test/twelve-create-join-flows.test.tsx | Tests  26 passed (26) |
| src/test/webhook-late-payment-closed-order.test.ts | Tests  9 passed (9) |

Baseline failures to compare against after each phase:
- catalog-sql-supersession.test.ts: 1 failed / 2 passed; test timed out at 30000ms (unrelated filename match).
- pdp-preview-parity.test.tsx: 3 failed / 3 passed (unrelated filename match; gallery parity assertions).
- release-payment-boundaries.test.ts: 1 failed / 7 passed; source-text idempotency assertion.
- rls-session-chat-lifecycle.test.ts: hook timed out at 10000ms.
- session-grant-boundary.test.ts: 1 failed / 5 passed; scanner test timed out at 30000ms.

Nine files were all skipped at baseline because their configured prerequisites were unavailable; counts are recorded as skipped, not passed.
| T24 | DONE | c3c0fee0a | 023-session-article-create.test.ts: 8 passed | Red: unresolved automation.server import before implementation; negative control forced draft status and failed the published assertion. Session creation remains best-effort; cron hook checks requireCronAuth. TSC still running without output after 60s; final gate pending. |
| PC review 2026-10-26 | REVIEWED | (this commit) | tsc 0 errors; 023-mcp-review-links 5/5, 023-query-never-undefined 3/3, 023-route-contract 1/1, 023-session-article-create 8/8, 023-session-article-pure 4/4, 023-session-articles.pglite 3/3, 023-ended-session-state 4/4, 023-slug-review-route 3/3, 022-rv-review-link 7/7, 022-rv-review-route-submit 6/6, 022-rv-mcp-content 7/7, session-core-contract 9/9, session-creation-full-matrix 18/18, preview-auth-storage-race 5/5 | Findings R1–R5 in docs/agentic/CLOUD_SWITCH_PROMPT.md §2 (R1 backfill anti-join bug; R2 do not merge to main before T25 noindex). Work continues on branch cloud/023. |
| R1 (cloud) | DONE | (this commit) | 023-session-article-backfill.test.ts: 1 passed; 023-session-article-create.test.ts: 8 passed; session-core-contract.test.ts: 9 passed | Haiku worker + coordinator review. Red: sessions query never called `.is("articles", null)`. Fix: PostgREST anti-join `.is("articles", null)` + JS guard `hasNoLinkedArticle`. Negative control (guard removed) re-created the session that already had an article. UNVERIFIED — anti-join behaviour against live PostgREST (mock only). |
| T25a (cloud) | DONE | (this commit) | 023-session-article-page.test.ts: 12 passed; 022-sm-store-mcp-matrix: 49 passed; 39 test files importing changed modules all green; tsc EXIT=0 | Haiku worker + coordinator review. Session articles get `noindex,follow` unless `metadata.indexable === true`; every public article list (journal/blog index, hubs, rails, related, authors, llms.txt, sitemap-articles + sitemap index count) carries `.or(excludesNonIndexableSessionArticles)`. Red: 5 failed / 7 passed before routes changed; negative control 4 failed. Coordinator caught a regression (fake client lacked `.or`, 12 failed) and gave the double a real `.or`. Live read-only check: filter keeps 3/3 current articles. Pre-existing failures confirmed at HEAD: mcp-attach-digital-asset-authority-audit 1 failed, t072-ga4-money-authority 3 failed. |
| T25b | OPEN | — | — | NOT DONE: `SessionReviewsSection` (FR-023 reviews as comments) and `SportsEvent` JSON-LD (FR-021). Merge blocker (noindex) is closed by T25a. |
| S016 (025) | DONE | (this commit) | mcp-feed-preview-diff-ids: 6 passed; 021-d3f6-feed-diff: 5 passed; 022-sm-store-mcp-matrix: 49 passed | Ported feed-diff fix 8bb70d07 (source + tests only) from the integration branch: per-variant price/stock, preorder kept for Meta/TikTok. |
| T26b (cloud) | DONE | (this commit) | 023-mcp-session-article: 26 passed; 023-mcp-review-links 5; mcp-registry-count 4; all-mcp-tools-registered 5; mcp-boundary-audit 8; s019-article-tools 7; 022-rv-review-link 7; 022-mcp-host-create-session-confirm 2; 022-sm-session-mcp-matrix 16; session-core-contract 9; verify-session-core-contract.cjs PASS | Haiku worker (no Skill tool in its toolset — skills read from disk, not loaded) + coordinator review. New `lookup.server.ts` (fail-soft summary), `get_session_article` (host/participant/staff, caller's RLS client), `admin_regenerate_session_article` (staff, preview→confirm_token→audit, refuses auto=false). Review-link tools + host_create_session add `article_url`. DEVIATION (coordinator decision): existing recap field `article_status` kept; new enum returned as `session_article_status` (additive, no consumer break). KNOWN LIMITATION: RLS hides draft articles from non-admin hosts, so a private session's host sees `none` not `private_draft` (least privilege kept). FR-025 nudges already exist (session-reviews.nudges.*; one push per attendee; host_request_reviews text says "two reminders" — mismatch to fix later). mcp-tool-error-contract-d9 lockfile control fails in cloud only (npm resolved mcp-js 0.20.1 vs bun.lock 0.20.0). |
| T07+T08+T09 (cloud lane PURE) | DONE | (see commit) | 023-formations: 11 passed; 023-payment-tick: 13 passed; 023-whatsapp-list: 5 passed | Red = unresolved modules; negative controls per module. COORDINATOR DECISION (SC-5): every payer scan sets `needs_review`, so `needs_review` alone means "host still has to approve" = ✅ "Pending host approval"; any blocking flag (incl. `suspicious`) = ⏳ "Payment check needed" (test updated; NC: guard removed → 3 failed). Receipt uploaded but OCR not finished → ⏳ check needed; waitlist/left/cancelled → no tick. 4-4-2 / 3-5-2 slot x/y are a layout choice. |
| T27 (cloud lane EMAIL) | DONE 2026-10-29 | w-ms-1028 | 023-marketing-send: 20 passed; 023-marketing-email: 13; 023-marketing-optin: 8; 023-marketing-unsubscribe-get: 2; i18n-domain-files-structure green | Consent (default OFF), signed `mu1` HMAC unsubscribe token, RFC 2369/8058 headers, separate delivery ledger. Sender added 2026-10-29: `marketing-send.ts` (pure: consent → headers → claim → send → settle) + `marketing-send.server.ts` (service-role ledger, provider transport, admin test-send). Consent is checked BEFORE the ledger, so a non-consenting user leaves no row. Claim before send; every attempt settles sent/suppressed/failed; `failed` stays retryable. Migration 20261029120000 adds the partial unique index that makes (campaign,user) unique — NOT applied. Footer copy in 7 locales. Test-send on /admin/email-health has no recipient parameter and honours consent with no test exception. Repaired a pre-existing test defect: 023-marketing-email pinned ROOT to /home/user/…, so its separation block had never run here. NOT BUILT: campaign blast (owner decision + reviewed audience). No email is sent anywhere. |
| T10+T11 (cloud lane SQL) | DONE | (see commit) | 023-session-lineup.pglite: 22 passed; 023-private-links.pglite: 11 passed; pending-migrations-safety 8; session-core-contract 9; verify-session-core-contract.cjs PASS | Migrations 20261026130000 + 130100 (NOT applied). session_participants untouched: spots free via an active-player rule + AFTER UPDATE trigger on participant_payments (rejected). join_and_claim calls the real join_session (stub in PGlite — join rules covered by their own suites). Live read-only check 2026-10-26: sessions.{joins_locked,end_at,status,host_id} exist; has_role(uuid,app_role), is_session_host(uuid,uuid), join_session(uuid) exist; 0 idle-in-transaction. Decisions: claims open until the session ends; rejected payment blocks claims; slot validity from position_limits keys (formation table stays in code). Apply note: CREATE TRIGGER on participant_payments takes SHARE ROW EXCLUSIVE — lock_timeout 8s, dry-run first. |
| T25b (cloud) | DONE | (see commit) | 023-session-article-reviews: 17 passed; 022-c-w3b-blog-social-ui 7; blog-seo 10; 022-rv-review-ui 18 | Reviews section under session articles (visible + consented only, verified badge, ended-only first-review link, states) + SportsEvent JSON-LD from real fields only (no aggregateRating; offers only for a real MYR fee). getPublicArticle exposes only public-session facts. Server fn caps at 50 reviews (no offset) — follow-up. Worker had no Skill tool. Pre-existing at HEAD: 022-ad-aeo llms.txt hub assertion. |
| T26a + R3 + R5 + T06 (cloud lane PAGE) | DONE | (see commit) | 023-review-card 7; 023-session-page-order 7; 023-ended-session-state 4; 015-session-ux 11; session-detail-state 18; session-state-guarantees 12; twelve-create-join-flows 26; session-core-contract 9; verify-session-core-contract PASS | Page regrouped to FR-007 (coordinator multiset check: only 3 original lines changed — R5 padding + 2 section openers; nothing deleted). Review card: XP promise only when `canReview` (attended + attended_at). R3: AI calls panel hidden unless `feature_flags.ai_calls`. R5 spacing UNVERIFIED visually. |
| Regression fix (coordinator) | DONE | (see commit) | session-query-actor 6 passed; 022-se-account-race 10 passed | Both went red at T02 (01f065045, green before 023): source-shape assertions. Updated to the new shape with the same strictness (key still carries the actor; actor-change branch must return). NC: actor dropped from key → 1 failed. |
| T19 (cloud lane FLEX) | DONE | (see commit) | 023-flex-visuals: 27 passed; 022-w4-flex-route-ui 11; flex-links 27 | Visual only; statuses from DB CHECK constraints; unknown → neutral. Coordinator: typed set scores filtered by shape (no cast). 5 red suites (015-competition-staff, 022-lg-flex-rules, 022-lg-flex-steps, admin-presentation-scope-guard, season-close-readiness) confirmed red at untouched HEAD. |
| Store lane (spec 025) | DONE | (see commit) | 025-store-marketing-tool 9; 025-store-promo-tool 7; 025-attach-media-confirm 6; 025-retry-import 5; 025-validate-jsonld-tool 4; 025-share-article 7; 025-marketplace-adapter-routing 9; mcp-attach-digital-asset-authority-audit 2 | S001/2/6/7/8/9/10/12 closed. S008 real bug fixed: validate_product_jsonld treated a missing price as a FREE offer; now refused (a real 0 price still passes). Owner decisions still open: S003, S004 (refund token — money path), S005 (article publish w/o drip check), S013, S014, S015. Adapters UNVERIFIED live (Phase D D01-D03). |
| T12 (cloud W2-A) | DONE | (see commit) | 023-lineup-server: 28 passed; session-core-contract 9; verify-session-core-contract PASS | One code path lineup.server.ts + 8 server fns (incl. no-auth getPublicSessionLineup: counts only for private sessions, no ticks for anon). Host check before every write; host move via guarded service-role RPC; audit rows; moved players notified (best-effort). NC: host guard removed → 3 failed. Migration raises SLOT_TAKEN (mapped to "Just taken — pick another"). UNVERIFIED: tick for non-host viewers depends on live RLS of participants/payments. |
| T13 + T17 (cloud W2-B) | DONE | (see commit) | 023-lineup-pitch: 15 passed | Pure pitch + team tabs (formation geometry, SUB bench cap, a11y list fallback, 44px, roving tabindex); guest preview hides names for private sessions. NC: private names / 44px. Local types.ts mirrors lineup.server types (to be unified in wave 3). |
| T15 + T16 (cloud W2-C) | PARTIAL | (see commit) | 023-youre-in: 7; 023-wizard-lineup: 12; session-creation-full-matrix 18; twelve-create-join-flows 26; no-unbound-submit-controls 4 | YoureInSheet (copy-then-open, group link only for chat.whatsapp.com) + ShareLineupButton; TeamsLineupStep in wizard step 2 (STEPS still 5; save after create never fails the create) and in ManageSessionSheet. NOT DONE (wave 3): enable-off not persisted, edit sheet doesn't read saved lineup, team names + WhatsApp link fields, YoureInSheet/ShareLineupButton wiring (T14). Components written before tests (no red-first for them; mutations prove the order + failure guarantees). |
| T16 gaps (cloud W3-B) | DONE | (see commit) | 023-lineup-server: 35 passed; 023-wizard-lineup: 25 passed; 023-session-lineup.pglite 22; 023-private-links.pglite 11; session-creation-full-matrix 18; twelve-create-join-flows 26; session-core-contract 9 | `enabled` persisted (RPC already had p_enabled; migration unchanged). Wizard toggle off = no settings row (today's behaviour). Edit sheet loads saved lineup + link (loading/error/retry). Team names ≤24 chars, kept when omitted. WhatsApp group link field (wizard + edit sheet), saved after create, failure never fails create. NC: enabled ignored → 2 failed. UNVERIFIED: no render test of ManageSessionSheet FormatView; 375px not checked. |
| T14 (cloud W3-A) | DONE | (see commit) | 023-join-pick-confirm: 16 passed; 023-session-page-order 7; 023-review-card 7; 023-ended-session-state 4; 015-session-ux 11; session-detail-state 18; twelve-create-join-flows 26; session-query-actor 6; 022-se-account-race 10; session-payment-rules 26; session-core-contract 9; verify PASS | Lineup block on the session page only when enabled (else Participants exactly as before); Join → Dua → PickSpotSheet; free = join+claim in one RPC, paid = existing doJoin then claim; SLOT_TAKEN retry; You're-in sheet; Share lineup in host tools. COORDINATOR FIX: a free lineup join refused with PHONE_REQUIRED / CATEGORY_RESTRICTED / SESSION_CLOSED / SESSION_LOCKED now hands over to the existing join flow (its phone/category sheets) instead of a dead-end message; lineup.server passes those codes through; the test's always-false join-refusal stub removed (real module). NC: hand-over off → 2 failed. NOT DONE: paid "You're in" after the payment check. Worker loaded no skills; no red-first for its suite. |
| T18 (cloud W3-C) | DONE | (see commit) | 023-mcp-lineup: 35 passed; 023-mcp-payment-by-name: 19 passed; registry/boundary/capability-matrix/confirm-token/admin-payments/host-create-session suites green | 8 tools (host_get_lineup, host_set_lineup, host_move_player, host_set_whatsapp_group, get_session_lineup, pick_my_lineup_spot, host_find_payment, host_get_payment_receipt) → registry 150. Every write preview → confirm_token → audit; receipt = signed link, 600 s, host/admin only, audited before return (fail closed); no phone/email/receipt path in output (asserted). COORDINATOR FIXES: host_set_lineup gains optional `enabled` (NC: forwarding removed → 1 failed); test handler calls typed like the repo's other MCP tests (tsc 0). Capability matrix gained 3 missing rows (was red at baseline). Receipt link is admin+host (moderators refused) — spec said "host/staff": kept least privilege. |
| T14b paid You're-in (cloud W4-A) | DONE | (see commit) | 023-join-pick-confirm: 22 passed; 023-session-page-order 7; session-payment-rules 26; tsc EXIT=0 | Paid lineup session: You're-in opens once (ref + sessionStorage guard) when the viewer has a spot, a receipt and a finished clean check (tickFor on the page's existing getMyPayment row; no new server call). Otherwise the existing toast. NC: guard removed → 1 failed. |
| T27b opt-in (cloud W4-B) | DONE | (see commit) | 023-marketing-consent.pglite: 10 passed; 023-marketing-optin: 8 passed; 023-marketing-email 13; pending-migrations-safety 8 | `set_my_marketing_email_consent(p_opt_in)` appended to unapplied migration 20261026130300 (own row only, anon no EXECUTE). Settings → Notifications "Marketing emails" switch, default OFF, caller's client only. NCs: REVOKE removed → anon test failed; default ON → test failed. Still NOT built: the campaign sender (no email is sent anywhere). |
| T20 (cloud) | DONE | (see commit) | i18n-no-missing-keys 6; i18n-domain-coverage 4; i18n-plurals 7; i18n-no-hardcoded-aria 5; all 31 src/test/023-* files green (406 tests); tsc EXIT=0 | 135 keys (sessions.lineup.*, sessions.page.*, sessions.review.*, articles.reviews.*, leagues.flex.*, settings.marketing.*) in en + ms/ar/id/tr/ur/fr overlay; English values identical to before. Coordinator: Arabic player count now has two/few/many forms (لاعبان / {count} لاعبين / {count} لاعبًا). Test i18n mocks switched to the real English translate (no assertion changed). NEEDS NATIVE-SPEAKER CHECK: all ms/ar/id/tr/ur/fr strings (machine-drafted); priority ar/ur and the Qibla/prayer matchday label. Not translated: whatsapp-list.ts labels, en-GB date formatting in two components. |
| Lovable scan fix (cloud) | DONE | (see commit) | 022-c3-e-season-close-dispute-overridable: 6 passed (red first: 4 failed); 022-w4-season-close-flex-unplayed 9; 022-c3-e-season-close-override 18; season-close-* green except the pre-existing season-close-readiness 2 admin-copy reds | Lovable "Staff can't close a season over a disputed result": a disputed flex match was also counted as unfinished and a disputed sheet as unsigned (hard blockers), so the C3-E override could never apply. A dispute now counts once, as a dispute. isReady now includes disputed and unsigned sheets so the admin button matches the server gate (before: a disputed/unsigned sheet could read "ready"). W4 test: "disputed" moved from the unplayed list to its own still-blocks case (C3-E rule supersedes). |
| T23 remainder / R4 (cloud) | DONE | (see commit) | 023-session-article-pure: 10 passed (red first 5 failed); 023-session-article-create: 10 passed (NC: lineup wiring off → 1 failed); all 023-session-article-* green | Match-play section from formations.ts only (football/futsal; others omit); numbers grounded. Coordinator wired the saved lineup (enabled only) into the refresh facts in automation.server.ts. factsHash includes formation → existing session articles refresh once. |
| 024 T001-T008 (cloud A1) + T009-T011 (A2) | DONE | 3bf1c963b + (see commit) | league-media-url 26; league-tiebreak-v2 17; league-staff-stages 13; standings-order 12 (v1 unchanged); static M1 10; PGlite M1 27; tsc 0 | Pure modules + M1 (not applied). Coordinator: v2 version string unified; overload initializer tsc fix; www.youtube.com allowed. T001 findings in 024 plan.md (no crest/short-code columns; sheet confirmed only by both captains; approveRegistration is a server fn). |

## Cloud wave 3 (2026-10-26 late) — append-only rows

| Task | Status | SHA | Tests | Notes |
|---|---|---|---|---|
| Host button on /sessions | DONE | 61e22212f | 023-sessions-host-cta: 19 passed; guardrail-primary-actions-reachable: 6 | FAB hidden only while the filter sheet is open; header pill; empty-state CTA. Browser look UNVERIFIED |
| Article hook budget | DONE | bf583bc35 | 023-session-article-create: 12 passed | 25 s run budget, 15 s AI timeout; live cron 362 timeout_milliseconds 60000 |
| Review→attendance claims + XP (owner D1) | WIP (unreviewed) | see WIP commit | 023-review-attendance-claim.pglite 37, -leaderboard.pglite 9, 5 vitest files 78; core-contract PASS | migration 20261026160000 NOT applied; open B2–B6 |
| Review reminders pipeline | WIP (unreviewed) | see WIP commit | 81 passed; 9 intentionally red (nudge ×2, MCP outputs ×7) | hook + planner + 3 emails; cron not scheduled |
| Review UI cards | WIP (unreviewed) | see WIP commit | 023-review-nudge-components: 45 passed | not wired into the session page |
| Backlog lanes SB-A..SB-D | NOT STARTED | — | — | recon preserved in bus/PC_WORKER_PROMPT.md |
| Guest-email match (owner D2) | NOT STARTED | — | — | design in bus/PC_WORKER_PROMPT.md RV4 |
