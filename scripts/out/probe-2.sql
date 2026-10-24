-- Read-only migration probe, part 2 of 2. SELECT only: no DDL, no DML.
SELECT '20260904030200_session_co_hosts.sql', 'index', 'idx_session_co_hosts_session', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_session_co_hosts_session')
UNION ALL
SELECT '20260904030200_session_co_hosts.sql', 'index', 'idx_session_co_hosts_user', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_session_co_hosts_user')
UNION ALL
SELECT '20260904030300_season_close_cron.sql', 'cron_job', 'season-close-daily', EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'season-close-daily')
UNION ALL
SELECT '20260904030400_league_standings_snapshot.sql', 'table', 'public.league_standings_snapshot', (to_regclass('public.league_standings_snapshot') IS NOT NULL)
UNION ALL
SELECT '20260904030400_league_standings_snapshot.sql', 'policy', 'league_standings_snapshot.Public read league standings snapshot', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_standings_snapshot' AND policyname = 'Public read league standings snapshot')
UNION ALL
SELECT '20260904030400_league_standings_snapshot.sql', 'index', 'idx_standings_snapshot_season', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_standings_snapshot_season')
UNION ALL
SELECT '20260904030500_clubs_verified_and_audit.sql', 'table', 'public.club_verification_audit', (to_regclass('public.club_verification_audit') IS NOT NULL)
UNION ALL
SELECT '20260904030500_clubs_verified_and_audit.sql', 'column', 'public.clubs.verified', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'clubs' AND column_name = 'verified')
UNION ALL
SELECT '20260904030500_clubs_verified_and_audit.sql', 'policy', 'club_verification_audit.Public read club verification audit', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_verification_audit' AND policyname = 'Public read club verification audit')
UNION ALL
SELECT '20260904030500_clubs_verified_and_audit.sql', 'index', 'idx_club_verification_audit_club', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_verification_audit_club')
UNION ALL
SELECT '20260904030650_honours_award_metadata.sql', 'function', 'public.confirm_flex_match_result(uuid,boolean,text)', (to_regprocedure('public.confirm_flex_match_result(uuid,boolean,text)') IS NOT NULL)
UNION ALL
SELECT '20260904030700_club_honours.sql', 'table', 'public.club_honours', (to_regclass('public.club_honours') IS NOT NULL)
UNION ALL
SELECT '20260904030700_club_honours.sql', 'policy', 'club_honours.Public read club honours', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_honours' AND policyname = 'Public read club honours')
UNION ALL
SELECT '20260904030700_club_honours.sql', 'index', 'idx_club_honours_club', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_honours_club')
UNION ALL
SELECT '20260904030800_fix_guest_order_support_trigger.sql', 'function', 'public.post_order_support_message(uuid,uuid,text)', (to_regprocedure('public.post_order_support_message(uuid,uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260904030800_fix_guest_order_support_trigger.sql', 'function', 'public.orders_post_status_to_support()', (to_regprocedure('public.orders_post_status_to_support()') IS NOT NULL)
UNION ALL
SELECT '20260904040000_club_media_draft_uploads.sql', 'policy', 'storage.club-media own draft upload', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'storage' AND policyname = 'club-media own draft upload')
UNION ALL
SELECT '20260904040000_club_media_draft_uploads.sql', 'policy', 'storage.club-media own draft update', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'storage' AND policyname = 'club-media own draft update')
UNION ALL
SELECT '20260904040000_club_media_draft_uploads.sql', 'policy', 'storage.club-media own draft delete', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'storage' AND policyname = 'club-media own draft delete')
UNION ALL
SELECT '20260904050000_refund_idempotency_ledger.sql', 'table', 'public.refund_requests', (to_regclass('public.refund_requests') IS NOT NULL)
UNION ALL
SELECT '20260904050000_refund_idempotency_ledger.sql', 'policy', 'refund_requests.refund_requests_admin_all', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'refund_requests' AND policyname = 'refund_requests_admin_all')
UNION ALL
SELECT '20260904050000_refund_idempotency_ledger.sql', 'index', 'idx_refund_requests_order_id', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_refund_requests_order_id')
UNION ALL
SELECT '20260904060000_server_side_xp_total.sql', 'function', 'public.get_my_total_xp()', (to_regprocedure('public.get_my_total_xp()') IS NOT NULL)
UNION ALL
SELECT '20260904070000_server_owned_chat_timestamps.sql', 'function', 'public.set_chat_message_created_at()', (to_regprocedure('public.set_chat_message_created_at()') IS NOT NULL)
UNION ALL
SELECT '20260904070000_server_owned_chat_timestamps.sql', 'trigger', 'dm_messages_server_created_at', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'dm_messages_server_created_at' AND NOT tgisinternal)
UNION ALL
SELECT '20260904070000_server_owned_chat_timestamps.sql', 'trigger', 'dm_messages_server_created_at_update', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'dm_messages_server_created_at_update' AND NOT tgisinternal)
UNION ALL
SELECT '20260904070000_server_owned_chat_timestamps.sql', 'trigger', 'session_dm_messages_server_created_at', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'session_dm_messages_server_created_at' AND NOT tgisinternal)
UNION ALL
SELECT '20260904070000_server_owned_chat_timestamps.sql', 'trigger', 'session_dm_messages_server_created_at_update', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'session_dm_messages_server_created_at_update' AND NOT tgisinternal)
UNION ALL
SELECT '20260904070000_server_owned_chat_timestamps.sql', 'trigger', 'session_chat_messages_server_created_at', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'session_chat_messages_server_created_at' AND NOT tgisinternal)
UNION ALL
SELECT '20260904070000_server_owned_chat_timestamps.sql', 'trigger', 'session_chat_messages_server_created_at_update', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'session_chat_messages_server_created_at_update' AND NOT tgisinternal)
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'table', 'public.club_chat_channels', (to_regclass('public.club_chat_channels') IS NOT NULL)
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'table', 'public.club_chat_messages', (to_regclass('public.club_chat_messages') IS NOT NULL)
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'table', 'public.club_chat_reports', (to_regclass('public.club_chat_reports') IS NOT NULL)
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'table', 'public.club_chat_moderation_logs', (to_regclass('public.club_chat_moderation_logs') IS NOT NULL)
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'table', 'public.club_member_mutes', (to_regclass('public.club_member_mutes') IS NOT NULL)
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_channels.club_chat_channels_select', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_channels' AND policyname = 'club_chat_channels_select')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_channels.club_chat_channels_admin_modify', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_channels' AND policyname = 'club_chat_channels_admin_modify')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_messages.club_chat_messages_select', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_messages' AND policyname = 'club_chat_messages_select')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_messages.club_chat_messages_insert', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_messages' AND policyname = 'club_chat_messages_insert')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_messages.club_chat_messages_soft_delete', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_messages' AND policyname = 'club_chat_messages_soft_delete')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_reports.club_chat_reports_insert', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_reports' AND policyname = 'club_chat_reports_insert')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_reports.club_chat_reports_select_admin', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_reports' AND policyname = 'club_chat_reports_select_admin')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_moderation_logs.club_chat_mod_logs_select_admin', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_moderation_logs' AND policyname = 'club_chat_mod_logs_select_admin')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_chat_moderation_logs.club_chat_mod_logs_insert_admin', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_chat_moderation_logs' AND policyname = 'club_chat_mod_logs_insert_admin')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_member_mutes.club_member_mutes_select', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_member_mutes' AND policyname = 'club_member_mutes_select')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'policy', 'club_member_mutes.club_member_mutes_admin_manage', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_member_mutes' AND policyname = 'club_member_mutes_admin_manage')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'index', 'idx_club_chat_messages_channel_active', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_chat_messages_channel_active')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'index', 'idx_club_chat_messages_sender', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_chat_messages_sender')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'index', 'idx_club_member_mutes_active', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_member_mutes_active')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'index', 'idx_club_chat_reports_message', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_chat_reports_message')
UNION ALL
SELECT '20260904120000_club_chat_schema.sql', 'index', 'idx_club_chat_mod_logs_club', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_chat_mod_logs_club')
UNION ALL
SELECT '20260905020100_season_close_jobs_rls_guard.sql', 'policy', 'season_close_jobs.season_close_jobs_service_role_all', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'season_close_jobs' AND policyname = 'season_close_jobs_service_role_all')
UNION ALL
SELECT '20260905020100_season_close_jobs_rls_guard.sql', 'policy', 'season_close_jobs.season_close_jobs_admin_all', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'season_close_jobs' AND policyname = 'season_close_jobs_admin_all')
UNION ALL
SELECT '20260905020150_tighten_league_roster_rls.sql', 'policy', 'league_team_players.league roster read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_team_players' AND policyname = 'league roster read')
UNION ALL
SELECT '20260905020200_discount_codes_currency.sql', 'column', 'public.discount_codes.currency', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'discount_codes' AND column_name = 'currency')
UNION ALL
SELECT '20260906020000_store_promotions_and_boosts_grants.sql', 'policy', 'xp_boosts.Admins manage all boosts', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'xp_boosts' AND policyname = 'Admins manage all boosts')
UNION ALL
SELECT '20260906030000_order_notification_cannot_reject_a_payment.sql', 'function', 'public.orders_post_status_to_support()', (to_regprocedure('public.orders_post_status_to_support()') IS NOT NULL)
UNION ALL
SELECT '20260906030000_order_notification_cannot_reject_a_payment.sql', 'function', 'public.support_messages_enforce_identity()', (to_regprocedure('public.support_messages_enforce_identity()') IS NOT NULL)
UNION ALL
SELECT '20260906030000_order_notification_cannot_reject_a_payment.sql', 'function', 'public.post_order_support_message(uuid,uuid,text)', (to_regprocedure('public.post_order_support_message(uuid,uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260906060000_public_read_league_seasons.sql', 'policy', 'league_seasons.seasons public read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_seasons' AND policyname = 'seasons public read')
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'table', 'public.commerce_welcome_claims', (to_regclass('public.commerce_welcome_claims') IS NOT NULL)
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'column', 'public.orders.commerce_quote', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'commerce_quote')
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'function', 'public.guard_commerce_quote()', (to_regprocedure('public.guard_commerce_quote()') IS NOT NULL)
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'function', 'public.guard_quoted_order_items()', (to_regprocedure('public.guard_quoted_order_items()') IS NOT NULL)
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'function', 'public.finalize_commerce_quote(uuid,jsonb)', (to_regprocedure('public.finalize_commerce_quote(uuid,jsonb)') IS NOT NULL)
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'policy', 'commerce_welcome_claims.commerce_welcome_read_own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'commerce_welcome_claims' AND policyname = 'commerce_welcome_read_own')
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'trigger', 'trg_orders_discount_recompute', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_orders_discount_recompute' AND NOT tgisinternal)
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'trigger', 'zz_commerce_quote_guard', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'zz_commerce_quote_guard' AND NOT tgisinternal)
UNION ALL
SELECT '20260906110000_commerce_quote_snapshot.sql', 'trigger', 'guard_quoted_order_items', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'guard_quoted_order_items' AND NOT tgisinternal)
UNION ALL
SELECT '20260906111000_store_payment_attempts.sql', 'table', 'public.store_payment_attempts', (to_regclass('public.store_payment_attempts') IS NOT NULL)
UNION ALL
SELECT '20260906111000_store_payment_attempts.sql', 'function', 'public.begin_store_payment_attempt(uuid,text,text)', (to_regprocedure('public.begin_store_payment_attempt(uuid,text,text)') IS NOT NULL)
UNION ALL
SELECT '20260906111000_store_payment_attempts.sql', 'function', 'public.complete_store_payment_attempt(uuid,text,uuid,text,text)', (to_regprocedure('public.complete_store_payment_attempt(uuid,text,uuid,text,text)') IS NOT NULL)
UNION ALL
SELECT '20260906111000_store_payment_attempts.sql', 'function', 'public.guard_commerce_payment_owner()', (to_regprocedure('public.guard_commerce_payment_owner()') IS NOT NULL)
UNION ALL
SELECT '20260906111000_store_payment_attempts.sql', 'trigger', 'commerce_payment_owner_guard', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'commerce_payment_owner_guard' AND NOT tgisinternal)
UNION ALL
SELECT '20260906112000_commerce_inventory_scope.sql', 'function', 'public.reserve_commerce_quote_stock(uuid,jsonb)', (to_regprocedure('public.reserve_commerce_quote_stock(uuid,jsonb)') IS NOT NULL)
UNION ALL
SELECT '20260906112000_commerce_inventory_scope.sql', 'function', 'public.reserve_order_stock(uuid)', (to_regprocedure('public.reserve_order_stock(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260906112000_commerce_inventory_scope.sql', 'function', 'public.orders_decrement_stock_on_paid()', (to_regprocedure('public.orders_decrement_stock_on_paid()') IS NOT NULL)
UNION ALL
SELECT '20260906112000_commerce_inventory_scope.sql', 'function', 'public.orders_release_reservation()', (to_regprocedure('public.orders_release_reservation()') IS NOT NULL)
UNION ALL
SELECT '20260906112000_commerce_inventory_scope.sql', 'function', 'public.release_expired_reservations()', (to_regprocedure('public.release_expired_reservations()') IS NOT NULL)
UNION ALL
SELECT '20260907040000_products_public_read_anon.sql', 'function', 'public.store_public_product_metadata(jsonb,text)', (to_regprocedure('public.store_public_product_metadata(jsonb,text)') IS NOT NULL)
UNION ALL
SELECT '20260907050000_public_read_sports_clubs_sponsors.sql', 'policy', 'sports.sports public read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sports' AND policyname = 'sports public read')
UNION ALL
SELECT '20260907050000_public_read_sports_clubs_sponsors.sql', 'policy', 'sponsors.sponsors public read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sponsors' AND policyname = 'sponsors public read')
UNION ALL
SELECT '20260907050000_public_read_sports_clubs_sponsors.sql', 'policy', 'clubs.clubs public read when listed', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clubs' AND policyname = 'clubs public read when listed')
UNION ALL
SELECT '20260912090000_admin_public_schema_metadata.sql', 'function', 'public.admin_list_public_schema_metadata(text[],boolean)', (to_regprocedure('public.admin_list_public_schema_metadata(text[],boolean)') IS NOT NULL)
UNION ALL
SELECT '20260912100000_public_catalogue_boundary_reconcile.sql', 'function', 'public.store_public_product_metadata(jsonb,text)', (to_regprocedure('public.store_public_product_metadata(jsonb,text)') IS NOT NULL)
UNION ALL
SELECT '20260912120000_orders_paid_at.sql', 'column', 'public.orders.paid_at', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'paid_at')
UNION ALL
SELECT '20260912120000_orders_paid_at.sql', 'index', 'idx_orders_paid_at', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_orders_paid_at')
UNION ALL
SELECT '20260914070000_membership_tier_owner_guard.sql', 'function', 'public.get_active_membership_tier(uuid)', (to_regprocedure('public.get_active_membership_tier(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260914163500_flex_match_attendance_participation_check.sql', 'policy', 'flex_match_attendance.flex_match_attendance participant or organizer insert', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flex_match_attendance' AND policyname = 'flex_match_attendance participant or organizer insert')
UNION ALL
SELECT '20260914200000_sessions_qr_token_column_revoke.sql', 'function', 'public.get_session_qr_token(uuid)', (to_regprocedure('public.get_session_qr_token(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260914210000_attended_at_server_stamp_boundary.sql', 'function', 'public.stamp_verified_attendance(uuid,text)', (to_regprocedure('public.stamp_verified_attendance(uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260914210000_attended_at_server_stamp_boundary.sql', 'function', 'public.stamp_verified_attendance_by_host(uuid,uuid,text)', (to_regprocedure('public.stamp_verified_attendance_by_host(uuid,uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260914210000_attended_at_server_stamp_boundary.sql', 'function', 'public.guard_session_participant_update()', (to_regprocedure('public.guard_session_participant_update()') IS NOT NULL)
UNION ALL
SELECT '20260914210000_attended_at_server_stamp_boundary.sql', 'function', 'public.checkin_with_qr_self(uuid,text)', (to_regprocedure('public.checkin_with_qr_self(uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260914210000_attended_at_server_stamp_boundary.sql', 'trigger', 'guard_session_participant_update', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'guard_session_participant_update' AND NOT tgisinternal)
UNION ALL
SELECT '20260915100000_join_session_current_gender_and_kicked_guard.sql', 'function', 'public.join_session(uuid)', (to_regprocedure('public.join_session(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260915110000_restock_order_items_atomic_latch.sql', 'function', 'public.restock_order_items(uuid)', (to_regprocedure('public.restock_order_items(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260916120000_restock_order_items_physical_scope.sql', 'function', 'public.restock_order_items(uuid)', (to_regprocedure('public.restock_order_items(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260918090000_attendance_qr_challenge_authority.sql', 'table', 'public.attendance_qr_challenges', (to_regclass('public.attendance_qr_challenges') IS NOT NULL)
UNION ALL
SELECT '20260918090000_attendance_qr_challenge_authority.sql', 'function', 'public.mint_attendance_challenge(uuid)', (to_regprocedure('public.mint_attendance_challenge(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260918090000_attendance_qr_challenge_authority.sql', 'function', 'public.consume_attendance_challenge(uuid,text,text)', (to_regprocedure('public.consume_attendance_challenge(uuid,text,text)') IS NOT NULL)
UNION ALL
SELECT '20260918090000_attendance_qr_challenge_authority.sql', 'function', 'public.guard_session_participant_attended_at()', (to_regprocedure('public.guard_session_participant_attended_at()') IS NOT NULL)
UNION ALL
SELECT '20260918090000_attendance_qr_challenge_authority.sql', 'function', 'public.checkin_with_qr_self(uuid,text)', (to_regprocedure('public.checkin_with_qr_self(uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260918090000_attendance_qr_challenge_authority.sql', 'index', 'attendance_challenge_lookup_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'attendance_challenge_lookup_idx')
UNION ALL
SELECT '20260918090000_attendance_qr_challenge_authority.sql', 'index', 'attendance_challenge_expiry_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'attendance_challenge_expiry_idx')
UNION ALL
SELECT '20260918090000_attendance_qr_challenge_authority.sql', 'trigger', 'trg_guard_participant_attended_at', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_guard_participant_attended_at' AND NOT tgisinternal)
UNION ALL
SELECT '20260918100000_verified_attendance_xp.sql', 'function', 'public.xp_on_participant_change()', (to_regprocedure('public.xp_on_participant_change()') IS NOT NULL)
UNION ALL
SELECT '20260918110000_session_chat_rls_narrow.sql', 'function', 'public.can_chat_in_session(uuid,uuid)', (to_regprocedure('public.can_chat_in_session(uuid,uuid)') IS NOT NULL)
UNION ALL
SELECT '20260918110000_session_chat_rls_narrow.sql', 'policy', 'session_chat_messages.session_chat send participants', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_chat_messages' AND policyname = 'session_chat send participants')
UNION ALL
SELECT '20260918110000_session_chat_rls_narrow.sql', 'policy', 'session_chat_reactions.reactions read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_chat_reactions' AND policyname = 'reactions read')
UNION ALL
SELECT '20260918110000_session_chat_rls_narrow.sql', 'policy', 'session_chat_reactions.reactions write own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_chat_reactions' AND policyname = 'reactions write own')
UNION ALL
SELECT '20260918120000_membership_event_ordering.sql', 'column', 'public.membership_billing_events.provider_time', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_events' AND column_name = 'provider_time')
UNION ALL
SELECT '20260918120000_membership_event_ordering.sql', 'column', 'public.membership_billing_events.tier', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_events' AND column_name = 'tier')
UNION ALL
SELECT '20260918120000_membership_event_ordering.sql', 'function_name', 'public.apply_membership_event', EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'apply_membership_event')
UNION ALL
SELECT '20260918130000_club_fee_payment_evidence.sql', 'column', 'public.club_memberships.amount_cents', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'club_memberships' AND column_name = 'amount_cents')
UNION ALL
SELECT '20260918140000_participant_enrichment_write_once.sql', 'function', 'public.guard_session_participant_update()', (to_regprocedure('public.guard_session_participant_update()') IS NOT NULL)
UNION ALL
SELECT '20260918140000_participant_enrichment_write_once.sql', 'trigger', 'guard_session_participant_update', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'guard_session_participant_update' AND NOT tgisinternal)
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'table', 'public.membership_provider_subscriptions', (to_regclass('public.membership_provider_subscriptions') IS NOT NULL)
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'column', 'public.membership_billing_intents.recurring_billing_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_intents' AND column_name = 'recurring_billing_id')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'column', 'public.memberships.recurring_billing_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'memberships' AND column_name = 'recurring_billing_id')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'column', 'public.memberships.cancel_at_period_end', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'memberships' AND column_name = 'cancel_at_period_end')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'column', 'public.membership_billing_events.tier', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_events' AND column_name = 'tier')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'column', 'public.membership_billing_events.provider_time', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_events' AND column_name = 'provider_time')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'column', 'public.membership_billing_intents.provider_creation_state', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_intents' AND column_name = 'provider_creation_state')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'column', 'public.membership_billing_intents.provider_creation_token', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_intents' AND column_name = 'provider_creation_token')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'column', 'public.membership_billing_intents.provider_creation_started_at', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_intents' AND column_name = 'provider_creation_started_at')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'function_name', 'public.apply_membership_event', EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'apply_membership_event')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'function_name', 'public.claim_membership_checkout_slot', EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'claim_membership_checkout_slot')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'function', 'public.resolve_provider_creation(uuid,text,text,text,text)', (to_regprocedure('public.resolve_provider_creation(uuid,text,text,text,text)') IS NOT NULL)
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'index', 'membership_provider_subscriptions_user_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'membership_provider_subscriptions_user_idx')
UNION ALL
SELECT '20260919120000_membership_canonical_recurring_binding.sql', 'index', 'membership_provider_subscriptions_user_active_uq', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'membership_provider_subscriptions_user_active_uq')
UNION ALL
SELECT '20260920121500_membership_provider_subscriptions_service_role_grants.sql', 'function', 'public.retire_membership_provider_subscription(uuid,text,text)', (to_regprocedure('public.retire_membership_provider_subscription(uuid,text,text)') IS NOT NULL)
UNION ALL
SELECT '20261006120000_flex_void_reversal_and_read_scope.sql', 'function', 'public.flex_void_match_effects(uuid)', (to_regprocedure('public.flex_void_match_effects(uuid)') IS NOT NULL)
UNION ALL
SELECT '20261006120000_flex_void_reversal_and_read_scope.sql', 'policy', 'flex_match_results.flex_match_results readable in season', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flex_match_results' AND policyname = 'flex_match_results readable in season')
UNION ALL
SELECT '20261007200000_session_slug_aliases.sql', 'table', 'public.session_slug_aliases', (to_regclass('public.session_slug_aliases') IS NOT NULL)
UNION ALL
SELECT '20261007200000_session_slug_aliases.sql', 'function', 'public.tg_session_slug_guard()', (to_regprocedure('public.tg_session_slug_guard()') IS NOT NULL)
UNION ALL
SELECT '20261007200000_session_slug_aliases.sql', 'function', 'public.tg_session_slug_archive()', (to_regprocedure('public.tg_session_slug_archive()') IS NOT NULL)
UNION ALL
SELECT '20261007200000_session_slug_aliases.sql', 'index', 'session_slug_aliases_session_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'session_slug_aliases_session_idx')
UNION ALL
SELECT '20261007200000_session_slug_aliases.sql', 'trigger', 'sessions_slug_guard', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sessions_slug_guard' AND NOT tgisinternal)
UNION ALL
SELECT '20261007200000_session_slug_aliases.sql', 'trigger', 'sessions_slug_archive', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'sessions_slug_archive' AND NOT tgisinternal)
UNION ALL
SELECT '20261008230000_d256_league_grants.sql', 'function', 'public.block_league_team_player_cross_season_duplicate()', (to_regprocedure('public.block_league_team_player_cross_season_duplicate()') IS NOT NULL)
UNION ALL
SELECT '20261008230000_d256_league_grants.sql', 'trigger', 'block_league_team_player_cross_season_duplicate', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'block_league_team_player_cross_season_duplicate' AND NOT tgisinternal)
UNION ALL
SELECT '20261009200000_s019_articles_product_id.sql', 'column', 'public.articles.product_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'product_id')
UNION ALL
SELECT '20261009200000_s019_articles_product_id.sql', 'column', 'public.articles.metadata', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'metadata')
UNION ALL
SELECT '20261009200000_s019_articles_product_id.sql', 'index', 'articles_product_id_key', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'articles_product_id_key')
UNION ALL
SELECT '20261009200100_s019_power_up_free_claim.sql', 'function', 'public.claim_free_product(uuid,uuid,text,jsonb,text)', (to_regprocedure('public.claim_free_product(uuid,uuid,text,jsonb,text)') IS NOT NULL)
UNION ALL
SELECT '20261009200200_s019_scheduled_publish_atomic.sql', 'function', 'public.process_scheduled_store_publishes()', (to_regprocedure('public.process_scheduled_store_publishes()') IS NOT NULL)
UNION ALL
SELECT '20261009200200_s019_scheduled_publish_atomic.sql', 'cron_job', 'ilwir-publish-due-products', EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ilwir-publish-due-products')
UNION ALL
SELECT '20261009200300_s019_cart_abandon_cron.sql', 'cron_job', 'ilwir-cart-abandonment', EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ilwir-cart-abandonment')
UNION ALL
SELECT '20261009200400_s019_payment_mode_memberships.sql', 'column', 'public.membership_billing_intents.payment_mode', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'membership_billing_intents' AND column_name = 'payment_mode')
UNION ALL
SELECT '20261009200400_s019_payment_mode_memberships.sql', 'column', 'public.memberships.payment_mode', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'memberships' AND column_name = 'payment_mode')
UNION ALL
SELECT '20261009200400_s019_payment_mode_memberships.sql', 'column', 'public.club_memberships.payment_mode', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'club_memberships' AND column_name = 'payment_mode');
