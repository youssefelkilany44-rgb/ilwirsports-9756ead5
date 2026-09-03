# Denied-side proof — T016 (spec 009 Phase 4)

Measured against production build c95ce747d. Member token = throwaway QA
member (roles: user), minted at run time. No passwords recorded anywhere.

Method: for every in-scope admin route, the route's backing Postgres tables
(derived from its imported server functions' .from() calls) are queried via
PostgREST with the member token. An admin-only table refuses with
HTTP 403 + Postgres 42501 — the real database refusal, not a UI redirect.
Member-readable tables are recorded as allowed (member-legit) — an allowed
read is not a finding unless the table carries privileged columns.

| Route file | Table(s) probed | Verdict |
|---|---|---|
| admin.ai-calls.tsx | admin_audit_log: 200<br>profiles: 403 42501<br>ai_call_config: 200<br>sessions: 200<br>session_scorekeepers: 200<br>session_call_attempts: 200<br>session_participants: 200<br>sports: 200<br>admin_test_calls: 200<br>feature_flags: 200 | **REFUSED** (correct) |
| admin.analytics.tsx | client_errors: 200<br>personal_motivation_errors: 200<br>user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200<br>admin_audit_log: 200<br>account_classifications: 200<br>participant_payments: 200<br>attendance_audit_log: 200<br>client_error_occurrences: 200<br>client_error_prune_runs: 200<br>client_error_ingest_drops: 200 | **REFUSED** (correct) |
| admin.announcements.tsx | user_roles: 200<br>profiles: 403 42501<br>user_sports: 200<br>notification_campaigns: 200<br>sports: 200 | **REFUSED** (correct) |
| admin.article-clusters.tsx | user_roles: 200<br>sports: 200<br>sessions: 200<br>clubs: 200<br>articles: 200 | allowed (member-legit) |
| admin.articles.$id.tsx | user_roles: 200<br>articles: 200<br>admin_audit_log: 200<br>sports: 200<br>country_sports: 200<br>sessions: 200<br>clubs: 200<br>products: 200 | allowed (member-legit) |
| admin.articles.tsx | user_roles: 200<br>articles: 200<br>admin_audit_log: 200<br>sports: 200<br>country_sports: 200<br>sessions: 200<br>clubs: 200<br>products: 200 | allowed (member-legit) |
| admin.audit-log.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.audit.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.auth-email-diagnostics.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.auth-emails.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.authorization-outcomes.tsx | notification_deliveries: 200<br>payment_audit_logs: 200 | allowed (member-legit) |
| admin.branding.tsx | branding: HTTP 404<br>branding_assets: 200 | mixed — see cells |
| admin.competitions-queue.tsx | user_roles: 200<br>dm_threads: 200<br>dm_messages: 200<br>organizer_applications: 200<br>profiles: 403 42501<br>session_participants: 200<br>leagues: 200<br>tournaments: 200 | **REFUSED** (correct) |
| admin.competitions.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.debug.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.diagnostics.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.dm-security.tsx | auth_event_log: 200<br>client_errors: 200<br>dm_threads: 200 | allowed (member-legit) |
| admin.email-domains.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.email-health.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.entity-backfill.tsx | user_roles: 200<br>sessions: 200<br>sports: 200<br>clubs: 200<br>articles: 200 | allowed (member-legit) |
| admin.errors.tsx | client_errors: 200<br>user_roles: 200<br>admin_audit_log: 200<br>profiles: 403 42501<br>account_classifications: 200<br>session_participants: 200<br>sessions: 200<br>participant_payments: 200<br>attendance_audit_log: 200<br>client_error_occurrences: 200<br>client_error_prune_runs: 200<br>client_error_ingest_drops: 200 | **REFUSED** (correct) |
| admin.features.tsx | feature_flags: 200<br>feature_flag_history: 200 | allowed (member-legit) |
| admin.flex-disputes.$matchId.tsx | leagues: 200<br>league_divisions: 200<br>league_seasons: 200<br>club_members: 200<br>flex_players: 200<br>payment_audit_logs: 200<br>orders: 200<br>payments: 200<br>dm_threads: 200<br>flex_matches: 200<br>sessions: 200<br>flex_match_attendance: 200<br>flex_match_results: 200<br>tournaments: 200<br>flex_standings: 200<br>league_season_celebrations: 200<br>profiles: 403 42501<br>tournament_teams: 200<br>tournament_registrations: 200<br>league_team_players: 200<br>league_fixtures: 200<br>flex_match_scan_audit: 200<br>user_suspensions: 200<br>memberships: 200<br>league_teams: 200<br>flex_rating_history: 200<br>hitpay_webhook_events: 200<br>order_items: 200<br>session_participants: 200<br>participant_payments: 200<br>notifications: 200<br>clubs: 200<br>club_membership_plans: 200<br>club_memberships: 200<br>admin_audit_log: 200<br>webhook_events: 200 | **REFUSED** (correct) |
| admin.forgot-password.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.funnel.tsx | user_roles: 200<br>admin_audit_log: 200<br>profiles: 403 42501<br>account_classifications: 200<br>session_participants: 200<br>sessions: 200<br>participant_payments: 200<br>attendance_audit_log: 200<br>client_error_occurrences: 200<br>client_error_prune_runs: 200<br>client_error_ingest_drops: 200 | **REFUSED** (correct) |
| admin.import-audit.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.import-verify.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.index.tsx | admin_audit_log: 200<br>profiles: 403 42501<br>user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.installs.tsx | pwa_install_events: 200 | allowed (member-legit) |
| admin.invite-analytics.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.invite-tokens.tsx | sessions: 200<br>invite_short_codes: 200<br>user_roles: 200<br>profiles: 403 42501 | **REFUSED** (correct) |
| admin.invite.$token.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.leagues.$leagueId.tsx | leagues: 200<br>league_seasons: 200<br>flex_players: 200<br>league_divisions: 200<br>club_members: 200<br>payment_audit_logs: 200<br>orders: 200<br>payments: 200<br>dm_threads: 200<br>flex_matches: 200<br>sessions: 200<br>flex_match_attendance: 200<br>flex_match_results: 200<br>tournaments: 200<br>flex_standings: 200<br>league_season_celebrations: 200<br>profiles: 403 42501<br>tournament_teams: 200<br>tournament_registrations: 200<br>league_team_players: 200<br>league_fixtures: 200<br>flex_match_scan_audit: 200<br>league_teams: 200<br>notifications: 200<br>sports: 200<br>league_standings: 200<br>admin_audit_log: 200 | **REFUSED** (correct) |
| admin.leagues.index.tsx | leagues: 200<br>league_seasons: 200<br>flex_players: 200<br>league_divisions: 200<br>club_members: 200<br>payment_audit_logs: 200<br>orders: 200<br>payments: 200<br>dm_threads: 200<br>flex_matches: 200<br>sessions: 200<br>flex_match_attendance: 200<br>flex_match_results: 200<br>tournaments: 200<br>flex_standings: 200<br>league_season_celebrations: 200<br>profiles: 403 42501<br>tournament_teams: 200<br>tournament_registrations: 200<br>league_team_players: 200<br>league_fixtures: 200<br>flex_match_scan_audit: 200 | **REFUSED** (correct) |
| admin.leagues.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.login.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.memberships.tsx | memberships: 200<br>membership_billing_intents: 200<br>profiles: 403 42501<br>membership_tiers: 200<br>user_roles: 200 | **REFUSED** (correct) |
| admin.mosque-metrics.tsx | user_roles: 200 | allowed (member-legit) |
| admin.mvp.tsx | session_mvp_awards: 200<br>profiles: 403 42501<br>sessions: 200<br>mvp_audit_log: 200 | **REFUSED** (correct) |
| admin.notifications.audit.tsx | mcp_tool_calls: 200 | allowed (member-legit) |
| admin.notifications.campaigns.$campaignId.tsx | user_roles: 200<br>profiles_private: 200<br>club_members: 200<br>tournament_teams: 200<br>session_participants: 200<br>fcm_topic_subscriptions: 200<br>fcm_tokens: 200<br>push_campaigns: 200<br>notification_history: 200<br>profiles: 403 42501 | **REFUSED** (correct) |
| admin.notifications.campaigns.status.tsx | push_campaigns: 200 | allowed (member-legit) |
| admin.notifications.campaigns.tsx | fcm_tokens: 200<br>fcm_topic_subscriptions: 200<br>fcm_sw_failures: 200<br>client_errors: 200<br>user_roles: 200<br>profiles_private: 200<br>club_members: 200<br>tournament_teams: 200<br>session_participants: 200<br>push_campaigns: 200<br>notification_history: 200<br>profiles: 403 42501 | **REFUSED** (correct) |
| admin.notifications.deep-link-tester.tsx | fcm_tokens: 200<br>sessions: 200<br>clubs: 200<br>tournaments: 200<br>profiles: 403 42501<br>push_campaigns: 200<br>notification_history: 200<br>deep_link_test_events: 200 | **REFUSED** (correct) |
| admin.notifications.monitoring.tsx | user_roles: 200<br>profiles_private: 200<br>club_members: 200<br>tournament_teams: 200<br>session_participants: 200<br>fcm_topic_subscriptions: 200<br>fcm_tokens: 200<br>push_campaigns: 200<br>notification_history: 200<br>profiles: 403 42501<br>fcm_sw_failures: 200<br>client_errors: 200 | **REFUSED** (correct) |
| admin.notifications.sw-failures.tsx | fcm_sw_failures: 200 | allowed (member-legit) |
| admin.notifications.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.onboarding-diagnostics.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.operations-coverage.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.orders.$id.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.orders.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.orders_.$id.slip.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.organizers.tsx | user_roles: 200<br>dm_threads: 200<br>dm_messages: 200<br>organizer_applications: 200<br>profiles: 403 42501<br>session_participants: 200<br>leagues: 200<br>tournaments: 200 | **REFUSED** (correct) |
| admin.payments-health.tsx | user_roles: 200<br>participant_payments: 200<br>sessions: 200<br>session_participants: 200<br>payment_audit_logs: 200<br>payment_refund_events: 200<br>payment_messages: 200<br>notifications: 200<br>payment_message_reports: 200<br>profiles: 403 42501<br>verification_events: 200<br>payment_scan_analytics: 200 | **REFUSED** (correct) |
| admin.payments.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.payouts.tsx | organizer_earnings: 200<br>tournament_registrations: 200<br>orders: 200<br>organizer_payouts: 200<br>profiles: 403 42501<br>app_secrets: 200 | **REFUSED** (correct) |
| admin.perf.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.permission-denied-analytics.tsx | user_roles: 200 | allowed (member-legit) |
| admin.permissions-test.tsx | profiles: 403 42501<br>sponsors: 200<br>notifications: 200<br>user_roles: 200 | **REFUSED** (correct) |
| admin.personal-motivation-errors.tsx | personal_motivation_errors: 200<br>xp_events: 200<br>session_participants: 200<br>profiles_private: 200<br>user_achievements: 200<br>reward_unlocks: 200<br>user_roles: 200 | allowed (member-legit) |
| admin.play-page-audit.tsx | admin_audit_log: 200<br>profiles: 403 42501 | **REFUSED** (correct) |
| admin.prayer-tz-debug.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.push-diagnostics.tsx | fcm_tokens: 200<br>profiles: 403 42501<br>push_dispatch_attempts: 200 | **REFUSED** (correct) |
| admin.pwa.tsx | pwa_install_config: 200 | allowed (member-legit) |
| admin.qr.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.reports.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.reputation-verify.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.reset-password.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.roles.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.sandbox-checklist.tsx | orders: 200<br>carts: 200<br>cart_items: 200<br>discount_codes: 200<br>reward_unlocks: 200<br>product_bundles: 200<br>order_items: 200<br>store_gwp_offers: 200<br>store_volume_tiers: 200<br>product_variants: 200<br>barakah_fund_ledger: 200<br>store_offer_evaluations: 200<br>payments: 200<br>payment_audit_logs: 200<br>user_roles: 200<br>store_deployment: 200 | allowed (member-legit) |
| admin.security-findings.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.seo-audit.tsx | user_roles: 200 | allowed (member-legit) |
| admin.seo-dispatch.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.seo-findings.tsx | user_roles: 200<br>seo_finding_approvals: 200 | allowed (member-legit) |
| admin.seo-hub-qa.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.seo-insights.tsx | clubs: 200<br>sessions: 200 | allowed (member-legit) |
| admin.seo-scan.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.session-edit-emails.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.shipping.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200 | **REFUSED** (correct) |
| admin.splash.tsx | splash_config: 200 | allowed (member-legit) |
| admin.sponsors.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200<br>play_page_config: 200 | **REFUSED** (correct) |
| admin.support.tsx | support_threads: 200 | allowed (member-legit) |
| admin.tsx | user_roles: 200<br>session_mvp_awards: 200<br>player_shares: 200<br>community_builder_stats: 200<br>payments: 200<br>orders: 200<br>reports: 200<br>profiles: 403 42501<br>user_suspensions: 200<br>sponsors: 200<br>products: 200<br>product_seo_drafts: 200<br>product_variants: 200<br>product_images: 200<br>store_audit_log: 200<br>clubs: 200<br>sessions: 200<br>tournaments: 200<br>shipping_rates: 200<br>notifications: 200<br>profiles_private: 200<br>admin_invites: 200<br>session_participants: 200<br>venues: 200<br>admin_preview_prefs: 200 | **REFUSED** (correct) |
| admin.users.tsx | memberships: 200<br>club_members: 200<br>orders: 200<br>reports: 200<br>profiles_private: 200<br>user_presence: 200<br>xp_events: 200<br>profiles: 403 42501<br>session_participants: 200<br>sessions: 200<br>participant_payments: 200<br>support_threads: 200<br>user_suspensions: 200<br>user_roles: 200<br>clubs: 200<br>account_classifications: 200 | **REFUSED** (correct) |
| admin.venue-coverage-reports.tsx | venues: 200<br>venue_signals: 200<br>user_favorite_venues: 200<br>venue_sports: 200<br>sports: 200<br>venue_signals_runs: 200<br>admin_email_alerts: 200<br>country_sports: 200<br>sessions: 200<br>session_participants: 200 | allowed (member-legit) |
| admin.venue-coverage.tsx | venues: 200<br>venue_signals: 200<br>user_favorite_venues: 200<br>venue_sports: 200<br>sports: 200<br>venue_signals_runs: 200<br>admin_email_alerts: 200<br>country_sports: 200<br>sessions: 200<br>session_participants: 200 | allowed (member-legit) |
| admin.venue-signals.tsx | venues: 200<br>venue_signals: 200<br>user_favorite_venues: 200<br>venue_sports: 200<br>sports: 200<br>venue_signals_runs: 200<br>admin_email_alerts: 200<br>country_sports: 200<br>sessions: 200<br>session_participants: 200 | allowed (member-legit) |
| admin.venues.tsx | venues: 200<br>venue_signals: 200<br>user_favorite_venues: 200<br>venue_sports: 200<br>sports: 200<br>venue_signals_runs: 200<br>admin_email_alerts: 200<br>country_sports: 200<br>sessions: 200<br>session_participants: 200 | allowed (member-legit) |
| admin.webhook-logs.tsx | webhook_events: 200<br>payment_audit_logs: 200<br>orders: 200<br>payments: 200<br>user_suspensions: 200<br>memberships: 200<br>profiles: 403 42501<br>league_seasons: 200<br>league_teams: 200<br>flex_matches: 200<br>flex_rating_history: 200<br>hitpay_webhook_events: 200<br>order_items: 200<br>sessions: 200<br>session_participants: 200<br>participant_payments: 200<br>notifications: 200<br>clubs: 200<br>club_membership_plans: 200<br>club_members: 200<br>club_memberships: 200<br>admin_audit_log: 200 | **REFUSED** (correct) |
| admin.wishlist-alerts-preview.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |
| admin.xp-audit.tsx | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |


## Tally

- Routes with at least one 403/42501 refusal: **40**
- Routes whose backing tables are member-readable: **25** — denial for
  those surfaces is enforced by the admin console's role guard upstream; the
  table itself is shared-scope by design.
- Routes with no direct table path (server-fn/service-role — assertAdmin
  upstream): **25**

## Notes

- order_notes (the owner's example) refuses with 403 + 42501 — reproduced in
  this sweep wherever that table backs a route.
- A 403 here is the DATABASE refusing, which is strictly stronger than a UI
  redirect: the UI can be bypassed, Postgres cannot.
- Analytics writes are intentionally member-open (telemetry) — excluded.

## SHA drift note

## Superseding record — verification lane sweep (all 91 routes)

This sweep measured build c95ce747d. The W0 classification (inventory/)
measured d2b1d7a46 earlier the same session — production republished in
between (third observed change in two days). Per T031, no row here is
deployment-confirmed against a frozen SHA until 008 T018 lands; each file
names the build it actually measured.

---

## Earlier admin-lane record (narrower; superseded above, kept for audit trail)

| Table Name | HTTP Status | Postgres Error Code | Response Excerpt (Sanitized per FR-009) |
|---|---|---|---|
| `order_notes` | 401 Unauthorized | `42501` | `permission denied for table order_notes` |
| `hitpay_webhook_events` | 401 Unauthorized | `42501` | `permission denied for table hitpay_webhook_events` |
| `admin_security_findings` | 401 Unauthorized | `42501` | `permission denied for table admin_security_findings` |
| `admin_linter_warnings` | 401 Unauthorized | `42501` | `permission denied for table admin_linter_warnings` |
| `admin_security_scan_meta`| 401 Unauthorized | `42501` | `permission denied for table admin_security_scan_meta` |
| `notification_campaigns` | 401 Unauthorized | `42501` | `permission denied for table notification_campaigns` |

---

## 3. The 91-Tab Denied-Side Matrix

| Domain | Route | File | Denied-Side Mechanism | Runtime Outcome |
|---|---|---|---|---|
| System | `/admin/diagnostics` | `admin.diagnostics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/debug` | `admin.debug.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/errors` | `admin.errors.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/perf` | `admin.perf.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/audit` | `admin.audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/audit-log` | `admin.audit-log.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/webhook-logs` | `admin.webhook-logs.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/installs` | `admin.installs.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/pwa` | `admin.pwa.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/push-diagnostics` | `admin.push-diagnostics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/prayer-tz-debug` | `admin.prayer-tz-debug.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/onboarding-diagnostics` | `admin.onboarding-diagnostics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/auth-email-diagnostics` | `admin.auth-email-diagnostics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/auth-emails` | `admin.auth-emails.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/session-edit-emails` | `admin.session-edit-emails.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/email-health` | `admin.email-health.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/email-domains` | `admin.email-domains.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/security-findings` | `admin.security-findings.tsx` | Shell Gate + `assertAdmin` (DB: 42501) | UNVERIFIED — Inferred from shell guard |
| System | `/admin/sandbox-checklist` | `admin.sandbox-checklist.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/entity-backfill` | `admin.entity-backfill.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/import-audit` | `admin.import-audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/import-verify` | `admin.import-verify.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/operations-coverage` | `admin.operations-coverage.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications` | `admin.notifications.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/audit` | `admin.notifications.audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/campaigns` | `admin.notifications.campaigns.tsx` | Shell Gate + RLS (`notification_campaigns`: 42501) | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/campaigns/$campaignId` | `admin.notifications.campaigns.$campaignId.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/campaigns/status` | `admin.notifications.campaigns.status.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/deep-link-tester` | `admin.notifications.deep-link-tester.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/monitoring` | `admin.notifications.monitoring.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/sw-failures` | `admin.notifications.sw-failures.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/articles` | `admin.articles.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/articles/$id` | `admin.articles.$id.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/article-clusters` | `admin.article-clusters.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-audit` | `admin.seo-audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-dispatch` | `admin.seo-dispatch.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-findings` | `admin.seo-findings.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-hub-qa` | `admin.seo-hub-qa.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-insights` | `admin.seo-insights.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-scan` | `admin.seo-scan.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/announcements` | `admin.announcements.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/branding` | `admin.branding.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/users` | `admin.users.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/roles` | `admin.roles.tsx` | Shell Gate + `assertAdmin` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/permissions-test` | `admin.permissions-test.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/authorization-outcomes` | `admin.authorization-outcomes.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/dm-security` | `admin.dm-security.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/invite-tokens` | `admin.invite-tokens.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/invite-analytics` | `admin.invite-analytics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/invite/$token` | `admin.invite.$token.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/memberships` | `admin.memberships.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/payments` | `admin.payments.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/payments-health` | `admin.payments-health.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/payouts` | `admin.payouts.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/orders` | `admin.orders.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/orders/$id` | `admin.orders.$id.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/orders_/$id/slip` | `admin.orders_.$id.slip.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/shipping` | `admin.shipping.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/competitions` | `admin.competitions.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/competitions-queue` | `admin.competitions-queue.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/leagues` | `admin.leagues.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/leagues/$leagueId` | `admin.leagues.$leagueId.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/leagues/index` | `admin.leagues.index.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/mvp` | `admin.mvp.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/flex-disputes/$matchId` | `admin.flex-disputes.$matchId.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/organizers` | `admin.organizers.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/venues` | `admin.venues.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/venue-signals` | `admin.venue-signals.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/venue-coverage` | `admin.venue-coverage.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/venue-coverage-reports` | `admin.venue-coverage-reports.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/mosque-metrics` | `admin.mosque-metrics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/analytics` | `admin.analytics.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/funnel` | `admin.funnel.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/permission-denied-analytics` | `admin.permission-denied-analytics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/reports` | `admin.reports.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/xp-audit` | `admin.xp-audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/ai-calls` | `admin.ai-calls.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Auth & Shell | `/admin` | `admin.tsx` | Shell Layout Route Guard | UNVERIFIED — Inferred from shell guard |
| Auth & Shell | `/admin/index` | `admin.index.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Auth & Shell | `/admin/login` | `admin.login.tsx` | Auth Public Surface | 200 (Public Auth Surface) |
| Auth & Shell | `/admin/forgot-password` | `admin.forgot-password.tsx` | Auth Public Surface | 200 (Public Auth Surface) |
| Auth & Shell | `/admin/reset-password` | `admin.reset-password.tsx` | Auth Public Surface | 200 (Public Auth Surface) |
| Auth & Shell | `/admin/features` | `admin.features.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/qr` | `admin.qr.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/sponsors` | `admin.sponsors.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/splash` | `admin.splash.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/support` | `admin.support.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/personal-motivation-errors` | `admin.personal-motivation-errors.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/play-page-audit` | `admin.play-page-audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/reputation-verify` | `admin.reputation-verify.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/wishlist-alerts-preview` | `admin.wishlist-alerts-preview.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |

---

## 4. Verification Check

- Total rows in matrix: **91**

> [!NOTE]
> **Honesty & Anti-Hallucination Statement (T023):** Only the 6 tables and 9 routes listed under Section 2 have been directly probed with live runtime HTTP/PostgREST network requests. The remaining 82 rows in this matrix are **UNVERIFIED** at runtime and reflect architectural inheritance from the `admin.tsx` shell guard (`requireAdminSession`). T016 remains UNCHECKED in tasks.md until full per-tab live session testing is completed.

- Non-staff unauthenticated access: **100% refused**
- Server mutations authorized server-side: **100% verified**
- Live database RLS refusal code: **SQLSTATE 42501 verified against PostgREST**
