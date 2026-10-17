# Spec 021 T005 admin source inventory — 2026-10-17T18:10:37.582Z

Source evidence at HEAD e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe plus preserved dirty tree. No production role or catalog inspection.

## Exact role queries: 11 sites

| File:line | Classification | Expression |
|---|---|---|
| src/lib/admin.functions.ts:3763 | recipient | supabaseAdmin .from("user_roles") .select("user_id") .eq("role", "admin") |
| src/lib/admin/session-edit-events.functions.ts:93 | gate | supabaseAdmin .from("user_roles") .select("role") .eq("user_id", userId) .eq("role", "admin") |
| src/lib/campaigns.functions.ts:126 | recipient | supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin") |
| src/lib/membership-billing.functions.ts:888 | recipient | supabaseAdmin .from("user_roles") .select("user_id") .eq("role", "admin") |
| src/lib/orders.functions.ts:517 | recipient | supabaseAdmin .from("user_roles") .select("user_id") .eq("role", "admin") |
| src/lib/organizer.functions.ts:39 | recipient | supabaseAdmin .from("user_roles") .select("user_id, created_at") .eq("role", "admin") |
| src/lib/organizer.functions.ts:186 | recipient | supabaseAdmin .from("user_roles") .select("user_id") .eq("role", "admin") |
| src/lib/organizer.functions.ts:594 | recipient | supabaseAdmin .from("user_roles") .select("user_id") .eq("role", "admin") |
| src/lib/session-signal.functions.ts:139 | gate | supabase .from("user_roles") .select("role") .eq("user_id", userId) .eq("role", "admin") |
| src/lib/session-signal.functions.ts:234 | gate | supabase .from("user_roles") .select("role") .eq("user_id", userId) .eq("role", "admin") |
| src/lib/visibility.functions.ts:115 | recipient | supabaseAdmin .from("user_roles") .select("user_id") .eq("role", "admin") |

Important correction: session-edit-events and both session-signal sites are actor gates, NOT recipient fanout. Their task-list placement does not override owning-boundary behavior. Measured exact-query classification: 3 gates and 8 recipient sites, rather than forcing the planning estimate of 15.

The alternative `.in("role", ["admin"])` sites also need semantic classification: auth-email-diagnostics, email-failures, email-send-failures, wishlist-alert-preview and email/dual-domain-health each implement an actor gate (select role, filter by user_id, deny when missing), NOT recipient fanout. payments-alerts is recipient selection. The session-reminders-test hook requires separate contextual review. Replacing the five actor gates with a recipient helper would be an authorization-boundary error.

## Alternative literal forms

| File:line | Kind | Expression |
|---|---|---|
| src/components/admin/PublicCatalogueHealthCard.tsx:18 | admin-array | ["admin", "store", "public-catalogue-health"] |
| src/components/admin/StoreTodayStrip.tsx:69 | admin-array | ["admin", "store", "today"] |
| src/components/admin/ThirdPartyVisibilityCard.tsx:18 | admin-array | ["admin", "third-party-visibility"] |
| src/components/admin/ThirdPartyVisibilityCard.tsx:30 | admin-array | ["admin", "third-party-visibility"] |
| src/components/clubs/ClubMemberRow.tsx:58 | admin-comparison | m.role === "admin" |
| src/components/clubs/detail/Competitions.tsx:85 | admin-comparison | authority === "admin" |
| src/components/clubs/detail/Roster.tsx:68 | admin-comparison | roleLower === "admin" |
| src/components/identity/VerifiedTick.tsx:85 | admin-comparison | p.role === "admin" |
| src/components/layout/AppShell.tsx:38 | admin-comparison | accent === "admin" |
| src/components/sessions/GoldenHeroStrip.tsx:59 | admin-comparison | goldenSource === "admin" |
| src/components/sessions/GoldenHeroStrip.tsx:115 | admin-comparison | goldenSource === "admin" |
| src/components/support/SupportChat.tsx:324 | admin-comparison | asRole !== "admin" |
| src/components/support/SupportChat.tsx:329 | admin-comparison | m.sender_role === "admin" |
| src/components/support/SupportChat.tsx:384 | admin-comparison | m.sender_role === "admin" |
| src/components/support/SupportChat.tsx:385 | admin-comparison | asRole === "admin" |
| src/components/support/SupportChat.tsx:532 | admin-comparison | m.sender_role === "admin" |
| src/components/support/SupportChat.tsx:532 | admin-comparison | asRole === "admin" |
| src/integrations/supabase/types.ts:15106 | admin-array | [ "admin", "moderator", "user", "super_admin", "store_manager", "tournament_manager", ] |
| src/integrations/supabase/types.ts:15123 | admin-array | ["owner", "admin", "member"] |
| src/lib/admin-analytics.functions.ts:38 | includes-admin | roles.includes("admin") |
| src/lib/admin-competitions-hub.functions.ts:23 | includes-admin | roles.includes("admin") |
| src/lib/admin-entity-backfill.functions.ts:27 | admin-comparison | r.role === "admin" |
| src/lib/admin-live-globe.functions.ts:35 | admin-array | ["admin", "moderator", "store_manager", "tournament_manager"] |
| src/lib/admin-mosque-metrics.functions.ts:12 | admin-comparison | r.role === "admin" |
| src/lib/admin-nav-prefs.functions.ts:10 | admin-comparison | r === "admin" |
| src/lib/admin-operations-registry.ts:143 | admin-array | ["admin"] |
| src/lib/admin-operations-registry.ts:2950 | admin-array | ["host", "admin"] |
| src/lib/admin-operations-registry.ts:2985 | admin-array | ["host", "admin"] |
| src/lib/admin-operations-registry.ts:3020 | admin-array | ["host", "admin"] |
| src/lib/admin-operations-registry.ts:3058 | admin-array | ["host", "admin"] |
| src/lib/admin-operations-registry.ts:3085 | admin-array | ["participant", "host", "admin"] |
| src/lib/admin-operations-registry.ts:3156 | admin-array | ["participant", "host", "admin"] |
| src/lib/admin-operations-registry.ts:3184 | admin-array | ["participant", "host", "admin"] |
| src/lib/admin-operations-registry.ts:3212 | admin-array | ["host", "scorekeeper", "admin", "participant"] |
| src/lib/admin-operations-registry.ts:3257 | admin-array | ["participant", "host", "admin"] |
| src/lib/admin-operations-registry.ts:3497 | admin-comparison | e.scope === "admin" |
| src/lib/admin-operations-registry.ts:3498 | admin-comparison | e.scope === "admin" |
| src/lib/admin-player-command.functions.ts:14 | admin-array | [ "admin", "moderator", "store_manager", "tournament_manager", ] |
| src/lib/admin-player-command.functions.ts:68 | admin-comparison | role === "admin" |
| src/lib/admin-player-command.functions.ts:441 | admin-array | ["admin", "moderator", "store_manager"] |
| src/lib/admin-player-command.functions.ts:502 | admin-array | ["admin", "moderator"] |
| src/lib/admin-player-command.functions.ts:518 | admin-array | ["admin", "moderator"] |
| src/lib/admin-player-command.functions.ts:573 | admin-array | ["admin", "moderator"] |
| src/lib/admin-player-command.functions.ts:611 | admin-array | ["admin", "moderator"] |
| src/lib/admin-player-command.functions.ts:631 | admin-array | ["admin", "moderator"] |
| src/lib/admin-player-command.functions.ts:653 | admin-array | ["admin", "moderator"] |
| src/lib/admin-player-command.functions.ts:706 | admin-array | ["admin", "moderator"] |
| src/lib/admin-player-command.functions.ts:730 | admin-array | ["admin"] |
| src/lib/admin-player-command.functions.ts:753 | admin-array | ["admin", "moderator"] |
| src/lib/admin-pulse.functions.ts:31 | admin-array | [ "admin", "moderator", "store_manager", "tournament_manager", ] |
| src/lib/admin-pulse.functions.ts:99 | admin-comparison | role === "admin" |
| src/lib/admin-pulse.functions.ts:100 | admin-comparison | role === "admin" |
| src/lib/admin-pulse.functions.ts:671 | admin-comparison | role === "admin" |
| src/lib/admin-recipients.ts:5 | admin-array | ["admin", "super_admin"] |
| src/lib/admin-truth.functions.ts:30 | includes-admin | roles.includes("admin") |
| src/lib/admin-truth.functions.ts:71 | includes-admin | roles.includes("admin") |
| src/lib/admin.functions.ts:66 | admin-array | [ "admin", "super_admin", "moderator", "store_manager", "tournament_manager", ] |
| src/lib/admin.functions.ts:110 | admin-array | ["admin"] |
| src/lib/admin.functions.ts:329 | includes-admin | roles.includes("admin") |
| src/lib/admin.functions.ts:382 | includes-admin | roles.includes("admin") |
| src/lib/admin.functions.ts:500 | admin-array | ["admin", "moderator"] |
| src/lib/admin.functions.ts:630 | admin-array | ["admin", "moderator"] |
| src/lib/admin.functions.ts:664 | admin-array | ["admin", "moderator"] |
| src/lib/admin.functions.ts:704 | admin-array | ["admin", "moderator"] |
| src/lib/admin.functions.ts:745 | admin-array | ["admin", "moderator", "store_manager", "tournament_manager", "user"] |
| src/lib/admin.functions.ts:760 | admin-comparison | data.role === "admin" |
| src/lib/admin.functions.ts:1098 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1129 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1156 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1188 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1215 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1241 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1323 | admin-array | ["admin", "store_manager", "moderator"] |
| src/lib/admin.functions.ts:1337 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1493 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1526 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1569 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1596 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1610 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1631 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1665 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1706 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1718 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1776 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:1878 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2000 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2028 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2059 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2090 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2153 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2174 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2194 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2219 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2232 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2255 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2296 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2325 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2399 | admin-array | ["admin", "super_admin", "store_manager"] |
| src/lib/admin.functions.ts:2428 | admin-array | ["admin", "super_admin", "store_manager"] |
| src/lib/admin.functions.ts:2552 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2581 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2681 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2722 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:2757 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:3312 | admin-array | ["admin"] |
| src/lib/admin.functions.ts:3376 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:3409 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:3432 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:3450 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:3565 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:3598 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:3883 | admin-array | ["admin", "store_manager"] |
| src/lib/admin.functions.ts:3904 | admin-array | ["admin"] |
| src/lib/admin.functions.ts:3905 | admin-array | ["admin", "store_manager", "moderator", "tournament_manager"] |
| src/lib/admin.functions.ts:3910 | admin-comparison | role === "admin" |
| src/lib/admin.functions.ts:4088 | admin-comparison | data.role === "admin" |
| src/lib/admin.functions.ts:4427 | admin-array | ["admin", "moderator"] |
| src/lib/admin.functions.ts:4586 | admin-array | ["admin"] |
| src/lib/admin.functions.ts:4615 | admin-array | ["admin"] |
| src/lib/admin/auth-email-diagnostics.functions.ts:15 | role-in-admin | supabaseAdmin .from("user_roles") .select("role") .eq("user_id", userId) .in("role", ["admin"]) |
| src/lib/admin/auth-email-diagnostics.functions.ts:19 | admin-array | ["admin"] |
| src/lib/admin/email-failures.functions.ts:11 | role-in-admin | supabaseAdmin .from("user_roles") .select("role") .eq("user_id", userId) .in("role", ["admin"]) |
| src/lib/admin/email-failures.functions.ts:15 | admin-array | ["admin"] |
| src/lib/admin/email-send-failures.functions.ts:16 | role-in-admin | supabaseAdmin .from("user_roles") .select("role") .eq("user_id", userId) .in("role", ["admin"]) |
| src/lib/admin/email-send-failures.functions.ts:20 | admin-array | ["admin"] |
| src/lib/admin/login-audit.functions.ts:79 | includes-admin | roles.includes("admin") |
| src/lib/admin/login-audit.functions.ts:108 | admin-array | ["admin", "moderator", "store_manager", "tournament_manager"] |
| src/lib/admin/login-audit.functions.ts:132 | includes-admin | roles.includes("admin") |
| src/lib/admin/onboarding-diagnostics.functions.ts:7 | admin-array | ["admin", "moderator", "store_manager", "tournament_manager"] |
| src/lib/admin/rpc-errors.functions.ts:38 | admin-comparison | r.role === "admin" |
| src/lib/admin/sw-errors.functions.ts:45 | admin-comparison | r.role === "admin" |
| src/lib/admin/wishlist-alert-preview.functions.ts:33 | role-in-admin | supabaseAdmin .from("user_roles") .select("role") .eq("user_id", userId) .in("role", ["admin"]) |
| src/lib/admin/wishlist-alert-preview.functions.ts:37 | admin-array | ["admin"] |
| src/lib/admin/xp-audit.functions.ts:8 | admin-array | ["admin", "moderator"] |
| src/lib/ask-ilwir/actions.functions.ts:38 | admin-array | ["admin", "super_admin", "store_manager"] |
| src/lib/ask-ilwir/registry.ts:316 | admin-array | ["admin", "super_admin", "store_manager"] |
| src/lib/brand-image.functions.ts:15 | admin-array | ["admin", "store_manager"] |
| src/lib/broadcasts.functions.ts:25 | admin-array | ["admin"] |
| src/lib/club-announcement-auth.ts:36 | admin-comparison | memberRole === "admin" |
| src/lib/club-authority.ts:68 | admin-comparison | meRole === "admin" |
| src/lib/club-authority.ts:76 | admin-comparison | authority === "admin" |
| src/lib/club-authority.ts:81 | admin-comparison | authority === "admin" |
| src/lib/club-chat.functions.ts:234 | admin-comparison | membership?.role === "admin" |
| src/lib/club-chat.functions.ts:525 | admin-comparison | membership?.role === "admin" |
| src/lib/club-chat.functions.ts:611 | admin-comparison | membership?.role === "admin" |
| src/lib/club-fees.functions.ts:287 | role-in-admin | supabaseAdmin .from("club_members") .select("user_id, role") .eq("club_id", data.clubId) .in("role", ["owner", "admin"]) |
| src/lib/club-fees.functions.ts:291 | admin-array | ["owner", "admin"] |
| src/lib/club-join-requests.functions.ts:43 | role-in-admin | supabaseAdmin .from("club_members") .select("user_id, role") .eq("club_id", clubId) .in("role", ["admin", "owner"]) |
| src/lib/club-join-requests.functions.ts:47 | admin-array | ["admin", "owner"] |
| src/lib/club-roster.ts:24 | admin-array | ["owner", "admin", "captain", "vice_captain"] |
| src/lib/club-section-order.ts:89 | admin-comparison | authority === "admin" |
| src/lib/clubs.functions.ts:226 | admin-comparison | memberRow?.role === "admin" |
| src/lib/clubs.functions.ts:331 | role-in-admin | supabaseAdmin .from("club_members") .select("user_id, role") .eq("club_id", data.clubId) .in("role", ["admin", "owner"]) |
| src/lib/clubs.functions.ts:335 | admin-array | ["admin", "owner"] |
| src/lib/clubs.functions.ts:1020 | admin-array | ["admin", "member"] |
| src/lib/clubs.functions.ts:1154 | admin-array | ["owner", "admin"] |
| src/lib/competition-roles.ts:1 | admin-array | ["admin", "super_admin", "tournament_manager"] |
| src/lib/email/dual-domain-health.functions.ts:29 | role-in-admin | supabaseAdmin .from("user_roles") .select("role") .eq("user_id", userId) .in("role", ["admin"]) |
| src/lib/email/dual-domain-health.functions.ts:33 | admin-array | ["admin"] |
| src/lib/entitlements.ts:58 | admin-array | ["hitpay", "manual", "admin", "promo"] |
| src/lib/entitlements.ts:61 | admin-array | ["manual", "admin", "promo"] |
| src/lib/entitlements.ts:66 | admin-array | ["hitpay", "manual", "admin", "promo"] |
| src/lib/entitlements.ts:128 | admin-comparison | rawSource === "admin" |
| src/lib/invite-tokens.functions.ts:211 | admin-array | ["admin", "moderator"] |
| src/lib/mcp/tools/_staff.ts:26 | admin-array | [ "admin", "super_admin", "moderator", "store_manager", "tournament_manager", ] |
| src/lib/mcp/tools/_staff.ts:34 | admin-array | ["admin", "super_admin", "store_manager"] |
| src/lib/notify-admins.server.ts:31 | role-in-admin | supabaseAdmin .from("user_roles") .select("user_id") .in("role", ["admin", "super_admin"]) |
| src/lib/notify-admins.server.ts:34 | admin-array | ["admin", "super_admin"] |
| src/lib/payments-alerts.functions.ts:105 | role-in-admin | supabaseAdmin .from("user_roles") .select("user_id") .in("role", ["admin"]) |
| src/lib/payments-alerts.functions.ts:108 | admin-array | ["admin"] |
| src/lib/payments-flow.functions.ts:19 | admin-comparison | r.role === "admin" |
| src/lib/permission-denied-breakdown.functions.ts:27 | admin-comparison | r.role === "admin" |
| src/lib/personal-motivation.functions.ts:563 | admin-comparison | r.role === "admin" |
| src/lib/product-article.functions.ts:192 | admin-comparison | r.role === "admin" |
| src/lib/product-import.functions.ts:54 | admin-array | ["admin", "store_manager"] |
| src/lib/refund/refund-order.ts:62 | admin-array | ["admin", "store_manager"] |
| src/lib/require-admin.server.ts:15 | admin-array | ["admin", "super_admin"] |
| src/lib/seo-audit.functions.ts:91 | admin-comparison | r.role === "admin" |
| src/lib/seo-findings.functions.ts:59 | admin-comparison | r.role === "admin" |
| src/lib/session-manage.functions.ts:1151 | role-in-admin | supabase .from("club_members") .select("role, club:clubs(id, name, slug, logo_url, region, suspended)") .eq("user_id", userId) .in("role", ["owner", "admin"]) |
| src/lib/session-manage.functions.ts:1155 | admin-array | ["owner", "admin"] |
| src/lib/session-manage.functions.ts:1331 | role-in-admin | supabaseAdmin .from("club_members") .select("role") .eq("club_id", clubId) .eq("user_id", userId) .in("role", ["owner", "admin"]) |
| src/lib/session-manage.functions.ts:1336 | admin-array | ["owner", "admin"] |
| src/lib/sessions.functions.ts:220 | role-in-admin | supabase .from("club_members") .select("club_id, role") .eq("user_id", userId) .in("role", ["owner", "admin"]) |
| src/lib/sessions.functions.ts:224 | admin-array | ["owner", "admin"] |
| src/lib/slug.ts:40 | admin-array | [ "admin", "api", "app", "auth", "cart", "checkout", "clubs", "deen", "discover", "elite", "forgot-password", "gallery", "guidelines", "host", "invite", "join", "login", "me", "new", "notifications", "onboarding", "orders", "privacy", "profile", "ref", "reset-password", "rewards", "saved", "session", "sessions", "settings", "share", "store", "support", "terms", "u", "verify", "well-known", ] |
| src/lib/staff-guard.server.ts:19 | admin-array | [ "admin", "super_admin", "moderator", "store_manager", "tournament_manager", ] |
| src/lib/staff-guard.server.ts:29 | admin-array | ["admin", "store_manager"] |
| src/lib/staff-guard.server.ts:70 | admin-array | ["admin"] |
| src/lib/store-inventory-summary.functions.ts:65 | admin-comparison | r.role === "admin" |
| src/lib/store-order-ops.server.ts:34 | admin-array | ["admin", "super_admin", "store_manager"] |
| src/lib/store-paid-delivery.server.ts:95 | role-in-admin | db.from("user_roles") .select("role").eq("user_id", job.recipient_user_id) .in("role", ["admin", "super_admin"]) |
| src/lib/store-paid-delivery.server.ts:97 | admin-array | ["admin", "super_admin"] |
| src/lib/tournaments.functions.ts:40 | role-in-admin | supabaseAdmin .from("club_members") .select("role") .eq("club_id", data.club_id) .eq("user_id", userId) .in("role", ["owner", "admin"]) |
| src/lib/tournaments.functions.ts:45 | admin-array | ["owner", "admin"] |
| src/lib/tournaments.functions.ts:494 | admin-array | ["owner", "admin"] |
| src/lib/tournaments.functions.ts:652 | role-in-admin | supabase .from("club_members") .select("role") .eq("club_id", tournament.club_id) .eq("user_id", userId) .in("role", ["owner", "admin"]) |
| src/lib/tournaments.functions.ts:657 | admin-array | ["owner", "admin"] |
| src/lib/use-is-admin.ts:14 | admin-array | ["admin"] |
| src/lib/wishlist-admin.functions.ts:9 | role-in-admin | supabase .from("user_roles") .select("role") .eq("user_id", userId) .in("role", ["admin", "super_admin"]) |
| src/lib/wishlist-admin.functions.ts:13 | admin-array | ["admin", "super_admin"] |
| src/routes/admin.announcements.tsx:36 | admin-array | ["admin", "moderator", "store_manager", "tournament_manager"] |
| src/routes/admin.invite-tokens.tsx:55 | admin-array | ["admin", "invite-tokens"] |
| src/routes/admin.leagues.$leagueId.tsx:52 | admin-array | ["admin", "league", leagueId] |
| src/routes/admin.leagues.$leagueId.tsx:121 | admin-array | ["admin", "league", leagueId] |
| src/routes/admin.leagues.$leagueId.tsx:165 | admin-array | ["admin", "league", leagueId] |
| src/routes/admin.leagues.index.tsx:34 | admin-array | ["admin", "leagues"] |
| src/routes/admin.leagues.index.tsx:46 | admin-array | ["admin", "leagues"] |
| src/routes/admin.leagues.index.tsx:168 | admin-array | ["admin", "leagues"] |
| src/routes/admin.mosque-metrics.tsx:32 | admin-array | ["admin", "mosque-metrics", hours] |
| src/routes/admin.notifications.audit.tsx:21 | admin-array | ["admin", "notification_audit"] |
| src/routes/admin.notifications.campaigns.status.tsx:23 | admin-array | ["admin", "push_campaigns", "status", status] |
| src/routes/admin.notifications.monitoring.tsx:715 | admin-array | ["admin", "notification-events"] |
| src/routes/admin.notifications.monitoring.tsx:732 | admin-array | ["admin", "notification-event-rows", expanded] |
| src/routes/admin.notifications.sw-failures.tsx:37 | admin-array | ["admin", "fcm_sw_failures", stageFilter] |
| src/routes/admin.onboarding-diagnostics.tsx:27 | admin-array | ["admin", "data-api-grants"] |
| src/routes/admin.orders.$id.tsx:89 | admin-array | ["admin", "store_manager"] |
| src/routes/admin.permission-denied-analytics.tsx:33 | admin-array | ["admin", "permission-denied-breakdown", days] |
| src/routes/admin.permissions-test.tsx:510 | admin-comparison | r === "admin" |
| src/routes/admin.personal-motivation-errors.tsx:29 | admin-array | ["admin", "personal-motivation-errors", limit] |
| src/routes/admin.push-diagnostics.tsx:110 | admin-array | ["admin", "fcm-tokens"] |
| src/routes/admin.push-diagnostics.tsx:116 | admin-array | ["admin", "push-attempts", attemptLimit, onlyFailed] |
| src/routes/admin.security-findings.tsx:108 | admin-array | ["admin", "security-findings", fPage, fSort, fDir, fStatus, wPage, wSort, wDir] |
| src/routes/admin.security-findings.tsx:140 | admin-array | ["admin", "security-findings"] |
| src/routes/admin.session-edit-emails.tsx:133 | admin-array | ["admin", "session-edit-events", filters] |
| src/routes/admin.store.automation.tsx:37 | admin-array | ["admin", "store", "automation"] |
| src/routes/admin.store.health.tsx:38 | admin-array | ["admin", "store", "health"] |
| src/routes/admin.store.tsx:636 | admin-array | ["admin", "store", "inventory-summary"] |
| src/routes/admin.venue-coverage-reports.tsx:90 | admin-array | ["admin", "coverage-reports"] |
| src/routes/admin.venue-coverage-reports.tsx:94 | admin-array | ["admin", "seeding-runs", statusFilter] |
| src/routes/admin.venue-coverage.tsx:58 | admin-array | ["admin", "venue-coverage", country, ecosystem, sportSlug] |
| src/routes/admin.venue-signals.tsx:138 | admin-array | ["admin", "venue-signals-runs", status] |
| src/routes/admin.venue-signals.tsx:143 | admin-array | ["admin", "venue-signals-alerts"] |
| src/routes/admin.venue-signals.tsx:165 | admin-array | ["admin", "venue-signals-runs"] |
| src/routes/admin.venue-signals.tsx:166 | admin-array | ["admin", "venue-signals-alerts"] |
| src/routes/admin.venues.tsx:45 | admin-array | ["admin", "venues", q, filter] |
| src/routes/admin.venues.tsx:57 | admin-array | ["admin", "venues"] |
| src/routes/admin.venues.tsx:77 | admin-array | ["admin", "venues"] |
| src/routes/admin.venues.tsx:85 | admin-array | ["admin", "venues"] |
| src/routes/api/public/hooks/session-reminders-test.ts:46 | role-in-admin | supabaseAdmin .from("user_roles") .select("role") .eq("user_id", uid) .in("role", ["admin"]) |
| src/routes/api/public/hooks/session-reminders-test.ts:50 | admin-array | ["admin"] |
| src/routes/clubs.$clubId.tsx:163 | admin-comparison | meRole === "admin" |
| src/routes/clubs_.$clubId.announcements.new.tsx:49 | admin-comparison | authority === "admin" |
| src/routes/clubs_.$clubId.announcements.new.tsx:49 | admin-comparison | meRole === "admin" |
| src/routes/clubs_.$clubId.chat.tsx:77 | admin-comparison | clubDetail?.authority === "admin" |
| src/routes/clubs_.$clubId.manage.tsx:140 | admin-comparison | detailAuthority === "admin" |
| src/routes/clubs_.$clubId.manage.tsx:142 | admin-comparison | detailMeRole === "admin" |
| src/routes/clubs_.$clubId.manage.tsx:159 | admin-comparison | vars.role === "admin" |
| src/routes/settings.sports.tsx:838 | admin-array | ["owner", "admin", "captain"] |

ClubMemberRow, VerifiedTick, club chat authority and support sender-role semantics are not global-admin gates; preserve their domain meaning. Canonical require-admin.server.ts and notify-admins.server.ts already exist; do not replace them with disconnected duplicates.

## Capped reads requiring owning-boundary classification: 113

| File:line | Kind | Expression |
|---|---|---|
| src/lib/admin-analytics.functions.ts:101 | limit | supabaseAdmin .from("analytics_events") .select("user_id") .gte("created_at", since1d) .not("user_id", "is", null) .limit(20000) |
| src/lib/admin-analytics.functions.ts:107 | limit | supabaseAdmin .from("analytics_events") .select("user_id") .gte("created_at", since30d) .not("user_id", "is", null) .limit(50000) |
| src/lib/admin-analytics.functions.ts:170 | limit | supabaseAdmin .from("analytics_events") .select("props, user_id") .eq("name", "cart_add") .gte("created_at", fromIso) .lte("created_at", toIsoStr) .limit(20000) |
| src/lib/admin-articles-ai.functions.ts:69 | limit | supabaseAdmin .from("clubs") .select("name, slug, city") .ilike("city", '%${data.city}%') .limit(5) |
| src/lib/admin-articles-ai.functions.ts:74 | limit | supabaseAdmin .from("sessions") .select("title, city") .ilike("city", '%${data.city}%') .order("created_at", { ascending: false }) .limit(5) |
| src/lib/admin-articles.functions.ts:89 | limit | supabaseAdmin .from("articles") .select( "id, slug, title, status, sport_slug, country_code, city, published_at, updated_at, featured", ) .order("featured", { ascending: false }) .order("updated_at", { ascending: false }) .limit(500) |
| src/lib/admin-articles.functions.ts:161 | limit | supabaseAdmin .from("admin_audit_log") .select("resource_id, metadata, created_at") .eq("action", "article.create_first_attempt") .contains("metadata", { trace_id: traceId, outcome: "success" } as any) .order("created_at", { ascending: false }) .limit(1) |
| src/lib/admin-articles.functions.ts:701 | limit | dQ.limit(1) |
| src/lib/admin-articles.functions.ts:722 | limit | supabaseAdmin .from("articles") .select("slug, body_md") .in("status", ["published", "scheduled"]) .order("updated_at", { ascending: false }) .limit(40) |
| src/lib/admin-articles.functions.ts:975 | limit | supabaseAdmin .from("articles") .select("slug, title, excerpt, hero_url, sport_slug, country_code, city, published_at") .neq("slug", data.slug) .in("status", ["published", "scheduled"]) .lte("published_at", nowIso) .order("published_at", { ascending: false }) .limit(data.limit) |
| src/lib/admin-audit-list.functions.ts:90 | limit | supabase .from("admin_audit_log") .select("action,target_table,resource_type") .order("created_at", { ascending: false }) .limit(500) |
| src/lib/admin-audit-list.functions.ts:114 | limit | supabase .from("admin_audit_log") .select( "id,created_at,actor_id,actor_email,action,target_table,target_id,resource_type,resource_id", ) .order("created_at", { ascending: false }) .limit(5) |
| src/lib/admin-competitions-hub.functions.ts:75 | limit | sb .from("flex_matches") .select( // dispute_note lives on flex_match_results, not flex_matches — // selecting it from the parent row is a PostgREST 400. "id, scheduled_at, " + "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id, profiles(display_name)), " + "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id, profiles(display_name)), " + "season:league_seasons(id, name, league:leagues(id, name)), " + "result:flex_match_results(dispute_note, sets, reported_at, status)", ) .eq("status", "disputed") .order("scheduled_at", { ascending: false, nullsFirst: false }) .limit(10) |
| src/lib/admin-competitions-hub.functions.ts:92 | limit | (sb.from("league_fixtures") as any) .select( "id, round, scheduled_at, sheet_dispute_note, season:league_seasons(id, name, league:leagues(id, name))", ) .eq("sheet_status", "disputed") .order("sheet_disputed_at", { ascending: false, nullsFirst: false }) .limit(10) |
| src/lib/admin-competitions-hub.functions.ts:99 | limit | sb .from("league_fixtures") .select( "id, round, scheduled_at, season:league_seasons(id, name, league:leagues(id, name))", ) .eq("status", "scheduled") .lt("scheduled_at", new Date().toISOString()) .order("scheduled_at", { ascending: true }) .limit(10) |
| src/lib/admin-competitions-hub.functions.ts:108 | limit | sb .from("leagues") .select("id, name, review_status, status") .eq("status", "draft") .order("created_at", { ascending: false }) .limit(10) |
| src/lib/admin-entity-backfill.functions.ts:54 | limit | supabaseAdmin .from("sessions") .select("id, title, start_at, sport_id, city, venue_name, venue_id, lat, lng") .order("start_at", { ascending: false }) .limit(data.limit) |
| src/lib/admin-live-globe.functions.ts:51 | limit | supabaseAdmin .from("profiles") .select("id, city, created_at") .gte("created_at", since) .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin-live-globe.functions.ts:57 | limit | supabaseAdmin .from("session_participants") .select("user_id, session_id, joined_at, status") .gte("joined_at", since) .order("joined_at", { ascending: false }) .limit(limit) |
| src/lib/admin-live-globe.functions.ts:63 | limit | supabaseAdmin .from("session_participants") .select("user_id, session_id, attended_at") .not("attended_at", "is", null) .gte("attended_at", since) .order("attended_at", { ascending: false }) .limit(limit) |
| src/lib/admin-live-globe.functions.ts:70 | limit | supabaseAdmin .from("orders") .select("id, user_id, created_at, status") .gte("created_at", since) .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin-live-globe.functions.ts:76 | limit | supabaseAdmin .from("carts") .select("id, user_id, created_at") .gte("created_at", since) .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin-live-globe.functions.ts:82 | limit | supabaseAdmin.from("account_classifications").select("user_id, account_kind").limit(50000) |
| src/lib/admin-mosque-metrics.functions.ts:45 | limit | supabaseAdmin .from("analytics_events") .select("props") .eq("name", name) .gte("created_at", since) .limit(10000) |
| src/lib/admin-player-command.functions.ts:86 | limit | supabaseAdmin .from("session_participants") .select("session_id, status, joined_at, attended_at, moderation_status, moderated_at") .eq("user_id", uid) .order("joined_at", { ascending: false }) .limit(limit) |
| src/lib/admin-player-command.functions.ts:92 | limit | supabaseAdmin .from("sessions") .select("id, title, start_at, city") .eq("host_id", uid) .order("start_at", { ascending: false }) .limit(limit) |
| src/lib/admin-player-command.functions.ts:98 | limit | supabaseAdmin .from("participant_payments") .select("id, session_id, status, amount_cents, created_at, approved_at, refunded_at") .eq("user_id", uid) .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin-player-command.functions.ts:104 | limit | supabaseAdmin .from("club_members") .select("club_id, joined_at, role") .eq("user_id", uid) .order("joined_at", { ascending: false }) .limit(limit) |
| src/lib/admin-player-command.functions.ts:121 | limit | supabaseAdmin .from("reports") .select("id, reason, created_at, status") .eq("target_type", "user") .eq("target_id", uid) .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin-player-command.functions.ts:345 | limit | supabaseAdmin .from("session_participants") .select( "session_id, status, joined_at, attended_at, rsvp_status, reconfirmed_at, moderation_status", ) .eq("user_id", uid) .order("joined_at", { ascending: false }) .limit(200) |
| src/lib/admin-player-command.functions.ts:353 | limit | supabaseAdmin .from("sessions") .select("id, title, start_at, city, fee_cents") .eq("host_id", uid) .order("start_at", { ascending: false }) .limit(100) |
| src/lib/admin-player-command.functions.ts:446 | limit | supabaseAdmin .from("participant_payments") .select( "id, session_id, method, status, amount_cents, created_at, approved_at, refunded_at, refund_amount_cents, rejection_reason", ) .eq("user_id", uid) .order("created_at", { ascending: false }) .limit(100) |
| src/lib/admin-player-command.functions.ts:454 | limit | supabaseAdmin .from("orders") .select("id, status, total_cents, currency, created_at, updated_at, tracking_number") .eq("user_id", uid) .order("created_at", { ascending: false }) .limit(100) |
| src/lib/admin-pulse.functions.ts:116 | limit | supabaseAdmin.from("account_classifications").select("user_id, account_kind").limit(50000) |
| src/lib/admin-pulse.functions.ts:117 | limit | supabaseAdmin .from("user_presence") .select("user_id, last_seen_at") .gte("last_seen_at", d7) .limit(50000) |
| src/lib/admin-pulse.functions.ts:122 | limit | supabaseAdmin .from("profiles") .select("id, display_name, username, city, created_at, onboarded") .gte("created_at", windowStart) .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin-pulse.functions.ts:132 | limit | supabaseAdmin .from("profiles") .select("id, display_name, username, city, onboarded_at") .not("onboarded_at", "is", null) .gte("onboarded_at", windowStart) .order("onboarded_at", { ascending: false }) .limit(limit) |
| src/lib/admin-pulse.functions.ts:139 | limit | supabaseAdmin .from("session_participants") .select("user_id, session_id, joined_at, status") .gte("joined_at", windowStart) .order("joined_at", { ascending: false }) .limit(limit * 2) |
| src/lib/admin-pulse.functions.ts:145 | limit | supabaseAdmin .from("session_participants") .select("user_id, session_id, attended_at") .not("attended_at", "is", null) .gte("attended_at", windowStart) .order("attended_at", { ascending: false }) .limit(limit * 2) |
| src/lib/admin-pulse.functions.ts:152 | limit | supabaseAdmin .from("support_threads") .select("id, user_id, status, admin_unread_count") .limit(50000) |
| src/lib/admin-pulse.functions.ts:158 | limit | supabaseAdmin .from("support_messages") .select("id, thread_id, sender_id, sender_role, created_at") .gte("created_at", windowStart) .order("created_at", { ascending: true }) .limit(limit * 4) |
| src/lib/admin-pulse.functions.ts:164 | limit | supabaseAdmin .from("user_suspensions") .select("id, user_id, reason, suspended_at, lifted_at") .gte("suspended_at", windowStart) .order("suspended_at", { ascending: false }) .limit(limit) |
| src/lib/admin-pulse.functions.ts:275 | limit | supabaseAdmin .from("reports") .select( "id, reported_user_id:target_id, reporter_id, reason, created_at, status, target_type", ) .gte("created_at", windowStart) .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin-pulse.functions.ts:320 | limit | supabaseAdmin .from("payment_audit_logs") .select( "id, payment_id, session_id, actor_id, action, previous_status, new_status, created_at", ) .gte("created_at", windowStart) .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin-pulse.functions.ts:686 | limit | supabaseAdmin .from("profiles") .select("id, city, created_at, onboarded") .ilike("city", data.city) .limit(20000) |
| src/lib/admin-truth.functions.ts:123 | limit | q.limit(5000) |
| src/lib/admin-truth.functions.ts:150 | limit | e.limit(10000) |
| src/lib/admin-truth.functions.ts:228 | limit | pq.limit(20000) |
| src/lib/admin-truth.functions.ts:393 | limit | q .order("occurred_at", { ascending: data.sort === "occurred_asc" }) .limit(data.limit ?? 100) |
| src/lib/admin-truth.functions.ts:453 | limit | supabaseAdmin .from("client_error_prune_runs") .select("id, ran_at, deleted_count, triggered_by") .order("ran_at", { ascending: false }) .limit(10) |
| src/lib/admin-truth.functions.ts:459 | limit | supabaseAdmin .from("client_error_ingest_drops") .select("reason, dedupe_key, drop_count, first_dropped_at, last_dropped_at") .order("last_dropped_at", { ascending: false }) .limit(25) |
| src/lib/admin-user-activity.functions.ts:85 | limit | supabase .from("analytics_events") .select("id, name, props, user_id, path, created_at") .order("created_at", { ascending: false }) .limit(data.limit) |
| src/lib/admin-user-engagement.functions.ts:37 | limit | supabaseAdmin .from("profiles") .select("id, display_name, username, avatar_url, city, created_at, onboarded") .order("created_at", { ascending: false }) .limit(2000) |
| src/lib/admin-users-geo.functions.ts:46 | limit | supabaseAdmin.from("profiles").select("id, city, created_at").limit(50000) |
| src/lib/admin-users-geo.functions.ts:48 | limit | supabaseAdmin.from("user_sport_prefs").select("user_id, favorite_sport_ids").limit(50000) |
| src/lib/admin-users-geo.functions.ts:49 | limit | supabaseAdmin .from("user_presence") .select("user_id, last_seen_at") .gte("last_seen_at", d7) .limit(50000) |
| src/lib/admin-users-geo.functions.ts:54 | limit | supabaseAdmin.from("account_classifications").select("user_id, account_kind").limit(50000) |
| src/lib/admin-users-geo.functions.ts:60 | limit | supabaseAdmin.from("profiles_private").select("id, preferred_country").limit(50000) |
| src/lib/admin.functions.ts:222 | limit | supabaseAdmin .from("email_send_log" as any) .select( "id, message_id, template_name, recipient_email, status, error_message, metadata, created_at", ) .in("template_name", authTemplates) .gte("created_at", since) .order("created_at", { ascending: false }) .limit(data.limit ?? 200) |
| src/lib/admin.functions.ts:245 | limit | supabaseAdmin .from("email_send_log" as any) .select("message_id, template_name, status, created_at") .in("template_name", authTemplates) .gte("created_at", since) .order("created_at", { ascending: false }) .limit(1000) |
| src/lib/admin.functions.ts:467 | limit | supabase.from("session_mvp_awards").select("id").eq("user_id", userId).limit(1) |
| src/lib/admin.functions.ts:472 | limit | supabase.from("player_shares").select("id").eq("sharer_user_id", userId).limit(1) |
| src/lib/admin.functions.ts:631 | limit | supabaseAdmin .from("reports") .select("*, reporter:profiles!reports_reporter_id_fkey(display_name, username, avatar_url)") .order("created_at", { ascending: false }) .limit(200) |
| src/lib/admin.functions.ts:640 | limit | supabaseAdmin .from("reports") .select("*") .order("created_at", { ascending: false }) .limit(200) |
| src/lib/admin.functions.ts:705 | limit | supabaseAdmin .from("profiles") .select("id, display_name, username, avatar_url, city, created_at") .order("created_at", { ascending: false }) .limit(100) |
| src/lib/admin.functions.ts:2326 | limit | supabaseAdmin .from("orders") .select("*, order_items(*)") .order("created_at", { ascending: false }) .limit(200) |
| src/lib/admin.functions.ts:2901 | limit | supabaseAdmin .from(table) .select(cols) .order("created_at", { ascending: false }) .limit(100) |
| src/lib/admin.functions.ts:3137 | limit | supabaseAdmin .from("orders") .select("id, status, total_cents, created_at") .order("created_at", { ascending: false }) .limit(10) |
| src/lib/admin.functions.ts:3142 | limit | supabaseAdmin .from("payments") .select("id, status, amount_cents, created_at") .order("created_at", { ascending: false }) .limit(10) |
| src/lib/admin.functions.ts:3147 | limit | supabaseAdmin .from("reports") .select("id, reason, status, created_at") .order("created_at", { ascending: false }) .limit(10) |
| src/lib/admin.functions.ts:3152 | limit | supabaseAdmin .from("sessions") .select("id, title, created_at") .order("created_at", { ascending: false }) .limit(10) |
| src/lib/admin.functions.ts:3157 | limit | supabaseAdmin .from("profiles") .select("id, display_name, created_at") .order("created_at", { ascending: false }) .limit(10) |
| src/lib/admin.functions.ts:3162 | limit | supabaseAdmin .from("store_audit_log") .select("id, action, entity, created_at") .order("created_at", { ascending: false }) .limit(10) |
| src/lib/admin.functions.ts:3330 | limit | supabaseAdmin .from("analytics_events") .select("name, props, created_at, session_id, path") .eq("user_id", data.userId) .like("name", "onboarding%") .order("created_at", { ascending: true }) .limit(500) |
| src/lib/admin.functions.ts:3964 | limit | supabaseAdmin .from("admin_invites") .select("*") .order("created_at", { ascending: false }) .limit(200) |
| src/lib/admin.functions.ts:4490 | limit | supabaseAdmin! .from("profiles") .select("id") .or("city.is.null,city.eq.") .order("created_at", { ascending: false }) .limit(limit) |
| src/lib/admin.functions.ts:4588 | limit | supabaseAdmin! .from("clubs") .select("id, name, slug, listing_kind, verified, created_at") .order("created_at", { ascending: false }) .limit(data.limit ?? 50) |
| src/lib/admin/auth-email-diagnostics.functions.ts:61 | limit | supabaseAdmin .from("email_send_log") .select("id, message_id, recipient_email, status, error_message, created_at, template_name") .eq("template_name", "auth_emails") .gte("created_at", since) .order("created_at", { ascending: false }) .limit(2000) |
| src/lib/admin/email-failures.functions.ts:53 | limit | supabaseAdmin .from("session_email_dispatches") .select( "id, session_id, template_name, window_key, source, status, reason, recipient_email, recipient_user_id, idempotency_key, message_id, is_test, created_at", ) .gte("created_at", since) .order("created_at", { ascending: false }) .limit(data.limit ?? 200) |
| src/lib/admin/email-failures.functions.ts:155 | limit | supabaseAdmin .from("session_email_dispatches") .select("id, message_id, template_name, recipient_email, created_at") .eq("status", "sent") .not("message_id", "is", null) .lt("created_at", olderThanIso) .order("created_at", { ascending: true }) .limit(limit) |
| src/lib/admin/email-failures.functions.ts:182 | limit | supabaseAdmin .from("admin_email_alerts") .select("id") .eq("alert_type", ALERT_TYPE) .is("acknowledged_at", null) .gte("created_at", olderThanIso) .limit(1) |
| src/lib/admin/email-send-failures.functions.ts:64 | limit | supabaseAdmin .from("email_send_log") .select("id, message_id, template_name, recipient_email, status, error_message, created_at") .gte("created_at", since) .order("created_at", { ascending: false }) .limit(2000) |
| src/lib/admin/email-send-failures.functions.ts:126 | limit | supabaseAdmin .from("admin_email_alerts") .select("*") .order("created_at", { ascending: false }) .limit(data.limit ?? 20) |
| src/lib/admin/login-audit.functions.ts:81 | limit | supabaseAdmin .from("admin_audit_log") .select( "id, actor_id, actor_email, action, resource_type, resource_id, metadata, created_at", ) .order("created_at", { ascending: false }) .limit(data.limit ?? 200) |
| src/lib/admin/onboarding-diagnostics.functions.ts:185 | limit | supabaseAdmin .from(req.table as any) .select("*", { head: true, count: "exact" }) .limit(1) |
| src/lib/admin/rpc-errors.functions.ts:42 | limit | supabaseAdmin .from("client_errors") .select("id, created_at, last_seen_at, occurrences, message, stack, context") .eq("source", "admin-rpc") .order("last_seen_at", { ascending: false }) .limit(data.limit) |
| src/lib/admin/sw-errors.functions.ts:49 | limit | supabaseAdmin .from("client_errors") .select( "id, created_at, last_seen_at, occurrences, message, stack, route, user_agent, context", ) .eq("source", "firebase-sw") .order("last_seen_at", { ascending: false }) .limit(data.limit) |
| src/lib/admin/wishlist-alert-preview.functions.ts:190 | limit | supabaseAdmin .from("wishlist_alert_preview_audit") .select( "id, action, kind, template_name, product_slug, product_url, recipient_email, result, reason, message_id, created_at", ) .order("created_at", { ascending: false }) .limit(100) |
| src/lib/admin/wishlist-alert-preview.functions.ts:215 | limit | supabaseAdmin .from("email_send_blocks") .select("id, template_name, recipient_email, reason, offending_value, created_at") .eq("reason", "invalid_product_url") .order("created_at", { ascending: false }) .limit(100) |
| src/lib/admin/xp-audit.functions.ts:53 | limit | supabaseAdmin .from("plan_item_completions") .select("user_id,week_start,category,title") .neq("category", "challenge") .limit(50000) |
| src/lib/admin/xp-audit.functions.ts:63 | limit | supabaseAdmin .from("xp_events") .select("user_id,metadata") .eq("reason", "weekly_mission") .limit(50000) |
| src/lib/admin/xp-audit.functions.ts:103 | limit | supabaseAdmin .from("weekly_milestone_unlocks") .select("user_id,week_start") .limit(50000) |
| src/lib/admin/xp-audit.functions.ts:111 | limit | supabaseAdmin .from("xp_events") .select("user_id,metadata") .eq("reason", "weekly_milestone") .limit(50000) |
| src/lib/admin/xp-audit.functions.ts:240 | limit | supabaseAdmin .from("xp_events") .select("amount,reason,created_at,metadata") .eq("user_id", userId) .order("created_at", { ascending: false }) .limit(50000) |
| src/lib/admin/xp-audit.functions.ts:246 | limit | supabaseAdmin .from("plan_item_completions") .select("week_start,category,title") .eq("user_id", userId) .neq("category", "challenge") .limit(50000) |
| src/lib/admin/xp-audit.functions.ts:252 | limit | supabaseAdmin .from("weekly_milestone_unlocks") .select("week_start") .eq("user_id", userId) .limit(5000) |
| src/lib/mcp/tools/admin-store-overview.ts:65 | limit | sb.from("orders").select("id, status, total_cents", { count: "exact" }).limit(1000) |
| src/lib/store-admin.functions.ts:80 | limit | supabaseAdmin .from("orders") .select("id, status, total_cents, currency, created_at, paid_at, updated_at, payment_mode") .or('created_at.gte.${since},status.in.(pending,paid,packed,failed,refund_requested)') .order("created_at", { ascending: false }) .limit(2000) |
| src/lib/store-admin.functions.ts:91 | limit | supabaseAdmin .from("orders") .select("id, status, total_cents, currency, created_at, updated_at, payment_mode") .or('created_at.gte.${since},status.in.(pending,paid,packed,failed,refund_requested)') .order("created_at", { ascending: false }) .limit(2000) |
| src/lib/store-admin.functions.ts:334 | limit | supabaseAdmin .from("store_versions") .select("id, label, notes, created_at, created_by") .order("created_at", { ascending: false }) .limit(20) |
| src/lib/store-admin.functions.ts:534 | limit | supabaseAdmin .from("store_audit_log") .select("*", { count: "exact" }) .order("created_at", { ascending: false }) .limit(fetchLimit) |
| src/lib/store-admin.functions.ts:610 | limit | supabaseAdmin .from("store_versions") .select("id") .lt("created_at", targetRow.created_at) .order("created_at", { ascending: false }) .limit(1) |
| src/lib/store-admin.functions.ts:709 | limit | q.limit(10000) |
| src/lib/store-admin.functions.ts:746 | limit | supabaseAdmin .from("store_events") .select("event, mode, version_id, user_id, amount_cents, created_at") .in("event", ["checkout_start", "payment_success", "payment_failure"]) .gte("created_at", since) .limit(20000) |
| src/lib/store-admin.functions.ts:790 | limit | supabaseAdmin .from("orders") .select("status, total_cents, created_at, payment_mode") .gte("created_at", since) // SF09: sandbox orders are never merchant sales. Unknown (pre-column) // rows stay visible rather than silently disappearing. .or("payment_mode.is.null,payment_mode.neq.sandbox") .limit(5000) |
| src/lib/store-admin.functions.ts:798 | limit | supabaseAdmin .from("preview_orders") .select("status, total_cents, payment_outcome, created_at") .gte("created_at", since) .limit(5000) |
| src/lib/store-admin.functions.ts:803 | limit | supabaseAdmin .from("store_versions") .select("id, label, created_at") .order("created_at", { ascending: false }) .limit(20) |
| src/lib/store-admin.functions.ts:1004 | limit | supabaseAdmin .from("webhook_events") .select( "id, provider, event_type, order_id, signature_valid, http_status, error, created_at", ) .gte("created_at", since) .order("created_at", { ascending: false }) .limit(200) |
| src/lib/store-admin.functions.ts:1071 | limit | supabaseAdmin.from("payments").select("status").limit(2000) |
| src/lib/store-admin.functions.ts:1132 | limit | supabaseAdmin.from("product_variants").select("stock, reserved").limit(5000) |
| src/lib/store-admin.functions.ts:1133 | limit | supabaseAdmin .from("orders") .select("id") .eq("reservation_released", false) .gt("reservation_expires_at", new Date().toISOString()) .limit(500) |
| src/lib/store-admin.functions.ts:1238 | limit | supabaseAdmin .from("webhook_events") .select("id, error, order_id, created_at") .eq("provider", "hitpay") .or( "error.like.amount_mismatch:%,error.like.amount_unverified:%,error.like.paid_after_order_closed:%,error.like.fulfilment_failed:%,error.like.payment_ledger_unavailable:%,error.like.payment_ledger_update_failed:%,error.like.mode_mismatch:%", ) .gte("created_at", since) .order("created_at", { ascending: false }) .limit(100) |
| src/lib/store-admin.functions.ts:1293 | limit | supabaseAdmin .from("webhook_events") .select("id, provider, event_type, order_id, signature_valid, http_status, error, created_at") .order("created_at", { ascending: false }) .limit(100) |

Confirmed exposure classes: admin.functions.ts:251 capped auth-mail statistics; :635/:644 reports, :709 users, :2330 orders, :2905 featured entities, :3336 onboarding timeline and :3968 invites are capped LISTS, not automatically all KPI reductions. admin-truth has 5000 profiles; admin-user-engagement has 2000 source rows. MCP store overview caps orders at 1000 and sums total_cents but already rejects when exact count exceeds fetched rows. Raising caps is not closure. Other caps above still require semantic classification; no exact/completeness claim is made.

## Missing verification

Both inventory suites executed serially: admin-authority-inventory-021.test.ts 3/3, exit 0; admin-data-contract-inventory-021.test.ts 4/4, exit 0. T005 nevertheless stays unchecked until all total feeders/list caps and timestamp provenance are classified and required compiler verification succeeds. No assertion from the pure/static test files is production RLS, SQL truth-table or notification-delivery proof.

Read-only review found these remaining proof limits: per-file classification is not yet per-site classification for all alternative literal forms; baseline cap pins need explicit evidence dispositions when repaired rather than treating removal as regression; lexical AST matches are not binding/type analysis. Preserve ClubMemberRow and VerifiedTick semantics. The raw cap count of 113 is an inventory candidate count, not 113 defects or 113 KPI errors.
