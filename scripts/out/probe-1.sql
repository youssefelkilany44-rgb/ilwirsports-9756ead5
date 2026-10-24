-- Read-only migration probe, part 1 of 2. SELECT only: no DDL, no DML.
SELECT '20260810153000_live_join_and_session_slug.sql', 'function', 'public.join_session(uuid)', (to_regprocedure('public.join_session(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260810153000_live_join_and_session_slug.sql', 'function', 'public.ensure_session_slug_on_insert()', (to_regprocedure('public.ensure_session_slug_on_insert()') IS NOT NULL)
UNION ALL
SELECT '20260810153000_live_join_and_session_slug.sql', 'trigger', 'trg_sessions_ensure_slug_on_insert', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_sessions_ensure_slug_on_insert' AND NOT tgisinternal)
UNION ALL
SELECT '20260810160000_join_session_repair_only.sql', 'function', 'public.join_session(uuid)', (to_regprocedure('public.join_session(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260810203000_join_session_gender_column_fix.sql', 'function', 'public.join_session(uuid)', (to_regprocedure('public.join_session(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260812014500_venue_activity_notification_runtime_repair.sql', 'function_name', 'public.enqueue_notification', EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'enqueue_notification')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.product_variants.gtin', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'product_variants' AND column_name = 'gtin')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.product_variants.mpn', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'product_variants' AND column_name = 'mpn')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.product_variants.price_cents', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'product_variants' AND column_name = 'price_cents')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.product_variants.sort', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'product_variants' AND column_name = 'sort')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.compare_at_price_cents', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'compare_at_price_cents')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.primary_media', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'primary_media')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.video_url', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'video_url')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.video_poster_url', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'video_poster_url')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.video_width', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'video_width')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.video_height', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'video_height')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.video_aspect', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'video_aspect')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.spin_frames', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'spin_frames')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'column', 'public.products.early_access_until', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'early_access_until')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'policy', 'product_packages.product packages authed read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'product_packages' AND policyname = 'product packages authed read')
UNION ALL
SELECT '20260813010000_store_prod_repair.sql', 'policy', 'product_packages.product packages admin write', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'product_packages' AND policyname = 'product packages admin write')
UNION ALL
SELECT '20260814020000_referral_growth_loop.sql', 'table', 'public.referral_events', (to_regclass('public.referral_events') IS NOT NULL)
UNION ALL
SELECT '20260814020000_referral_growth_loop.sql', 'function_name', 'public.grant_membership_days', EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'grant_membership_days')
UNION ALL
SELECT '20260814020000_referral_growth_loop.sql', 'policy', 'referral_events.referral_events read own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'referral_events' AND policyname = 'referral_events read own')
UNION ALL
SELECT '20260814020000_referral_growth_loop.sql', 'index', 'referral_events_referrer_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'referral_events_referrer_idx')
UNION ALL
SELECT '20260815090002_member_store_discount.sql', 'column', 'public.orders.member_tier_snapshot', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'member_tier_snapshot')
UNION ALL
SELECT '20260815090002_member_store_discount.sql', 'function', 'public.orders_recompute_totals()', (to_regprocedure('public.orders_recompute_totals()') IS NOT NULL)
UNION ALL
SELECT '20260815090002_member_store_discount.sql', 'function', 'public.orders_discount_change_recompute()', (to_regprocedure('public.orders_discount_change_recompute()') IS NOT NULL)
UNION ALL
SELECT '20260815090002_member_store_discount.sql', 'trigger', 'trg_orders_discount_recompute', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_orders_discount_recompute' AND NOT tgisinternal)
UNION ALL
SELECT '20260818160000_amount_freeship_promo.sql', 'column', 'public.orders.reward_amount_cents', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'reward_amount_cents')
UNION ALL
SELECT '20260818160000_amount_freeship_promo.sql', 'function', 'public.orders_recompute_totals()', (to_regprocedure('public.orders_recompute_totals()') IS NOT NULL)
UNION ALL
SELECT '20260818160000_amount_freeship_promo.sql', 'function', 'public.orders_discount_change_recompute()', (to_regprocedure('public.orders_discount_change_recompute()') IS NOT NULL)
UNION ALL
SELECT '20260818160000_amount_freeship_promo.sql', 'trigger', 'trg_orders_discount_recompute', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_orders_discount_recompute' AND NOT tgisinternal)
UNION ALL
SELECT '20260820000000_admin_order_management.sql', 'table', 'public.order_notes', (to_regclass('public.order_notes') IS NOT NULL)
UNION ALL
SELECT '20260820000000_admin_order_management.sql', 'policy', 'order_notes.order notes admin all', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'order_notes' AND policyname = 'order notes admin all')
UNION ALL
SELECT '20260820000000_admin_order_management.sql', 'policy', 'order_notes.order notes customer read own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'order_notes' AND policyname = 'order notes customer read own')
UNION ALL
SELECT '20260820000000_admin_order_management.sql', 'index', 'idx_order_notes_order_id', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_order_notes_order_id')
UNION ALL
SELECT '20260820000000_admin_order_management.sql', 'enum_value', 'order_status:refund_requested', EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'order_status' AND e.enumlabel = 'refund_requested')
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'column', 'public.product_variants.reserved', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'product_variants' AND column_name = 'reserved')
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'column', 'public.orders.reservation_expires_at', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'reservation_expires_at')
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'column', 'public.orders.reservation_released', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'reservation_released')
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'function', 'public.reserve_order_stock(uuid)', (to_regprocedure('public.reserve_order_stock(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'function', 'public.orders_decrement_stock_on_paid()', (to_regprocedure('public.orders_decrement_stock_on_paid()') IS NOT NULL)
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'function', 'public.orders_release_reservation()', (to_regprocedure('public.orders_release_reservation()') IS NOT NULL)
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'function', 'public.release_expired_reservations()', (to_regprocedure('public.release_expired_reservations()') IS NOT NULL)
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'index', 'idx_orders_pending_reservation_expiry', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_orders_pending_reservation_expiry')
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'trigger', 'trg_orders_release_reservation', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_orders_release_reservation' AND NOT tgisinternal)
UNION ALL
SELECT '20260821140000_stock_reservation.sql', 'cron_job', 'release_expired_reservations', EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'release_expired_reservations')
UNION ALL
SELECT '20260822010000_dynamic_catalog_visible.sql', 'column', 'public.products.catalog_visible', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'catalog_visible')
UNION ALL
SELECT '20260822020000_club_ownership_transfer.sql', 'table', 'public.club_ownership_audit', (to_regclass('public.club_ownership_audit') IS NOT NULL)
UNION ALL
SELECT '20260822020000_club_ownership_transfer.sql', 'function', 'public.transfer_club_ownership(uuid,uuid)', (to_regprocedure('public.transfer_club_ownership(uuid,uuid)') IS NOT NULL)
UNION ALL
SELECT '20260822020000_club_ownership_transfer.sql', 'policy', 'club_ownership_audit.club ownership audit read by admins', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_ownership_audit' AND policyname = 'club ownership audit read by admins')
UNION ALL
SELECT '20260822020000_club_ownership_transfer.sql', 'index', 'idx_club_ownership_audit_club', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_ownership_audit_club')
UNION ALL
SELECT '20260823140000_golden_session_tier_bonus.sql', 'function', 'public.xp_events_apply_boost()', (to_regprocedure('public.xp_events_apply_boost()') IS NOT NULL)
UNION ALL
SELECT '20260823140000_golden_session_tier_bonus.sql', 'function', 'public.award_golden_session_tier_bonus(uuid,uuid,int)', (to_regprocedure('public.award_golden_session_tier_bonus(uuid,uuid,int)') IS NOT NULL)
UNION ALL
SELECT '20260823140000_golden_session_tier_bonus.sql', 'enum_value', 'xp_reason:golden_tier_bonus', EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'xp_reason' AND e.enumlabel = 'golden_tier_bonus')
UNION ALL
SELECT '20260823140100_monthly_membership_xp_boost.sql', 'function', 'public.grant_monthly_membership_boosts()', (to_regprocedure('public.grant_monthly_membership_boosts()') IS NOT NULL)
UNION ALL
SELECT '20260823140100_monthly_membership_xp_boost.sql', 'cron_job', 'grant-monthly-membership-boosts', EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grant-monthly-membership-boosts')
UNION ALL
SELECT '20260823150000_notification_quiet_hours_kl_default.sql', 'function_name', 'public.enqueue_notification', EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'enqueue_notification')
UNION ALL
SELECT '20260823150500_guard_flex_match_result_update.sql', 'function', 'public.guard_flex_match_result_update()', (to_regprocedure('public.guard_flex_match_result_update()') IS NOT NULL)
UNION ALL
SELECT '20260823150500_guard_flex_match_result_update.sql', 'trigger', 'guard_flex_match_result_update', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'guard_flex_match_result_update' AND NOT tgisinternal)
UNION ALL
SELECT '20260823151000_fix_tournament_advance_double_fill.sql', 'function', 'public.tournament_match_advance_winner()', (to_regprocedure('public.tournament_match_advance_winner()') IS NOT NULL)
UNION ALL
SELECT '20260823152000_referral_milestone_grants.sql', 'table', 'public.referral_milestone_grants', (to_regclass('public.referral_milestone_grants') IS NOT NULL)
UNION ALL
SELECT '20260823152000_referral_milestone_grants.sql', 'policy', 'referral_milestone_grants.referral_milestone_grants owner read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'referral_milestone_grants' AND policyname = 'referral_milestone_grants owner read')
UNION ALL
SELECT '20260823153000_dm_message_update_thread_guard.sql', 'policy', 'dm_messages.dm_messages update own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'dm_messages' AND policyname = 'dm_messages update own')
UNION ALL
SELECT '20260823154000_ai_call_slot_atomic_claim.sql', 'function', 'public.claim_ai_call_slot(uuid,uuid,integer,integer,integer)', (to_regprocedure('public.claim_ai_call_slot(uuid,uuid,integer,integer,integer)') IS NOT NULL)
UNION ALL
SELECT '20260823160000_reserve_order_stock_guest_fix.sql', 'function', 'public.reserve_order_stock(uuid)', (to_regprocedure('public.reserve_order_stock(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260823170000_products_thumb_url.sql', 'column', 'public.products.thumb_url', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'thumb_url')
UNION ALL
SELECT '20260823180000_discount_code_atomic_redemption.sql', 'column', 'public.orders.discount_code_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'discount_code_id')
UNION ALL
SELECT '20260823180000_discount_code_atomic_redemption.sql', 'column', 'public.orders.discount_released', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'discount_released')
UNION ALL
SELECT '20260823180000_discount_code_atomic_redemption.sql', 'function', 'public.redeem_discount_code(uuid)', (to_regprocedure('public.redeem_discount_code(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260823180000_discount_code_atomic_redemption.sql', 'function', 'public.release_discount_code(uuid)', (to_regprocedure('public.release_discount_code(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260823180000_discount_code_atomic_redemption.sql', 'function', 'public.orders_release_discount()', (to_regprocedure('public.orders_release_discount()') IS NOT NULL)
UNION ALL
SELECT '20260823180000_discount_code_atomic_redemption.sql', 'trigger', 'trg_orders_release_discount', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_orders_release_discount' AND NOT tgisinternal)
UNION ALL
SELECT '20260823190000_session_cancel_refund_ledger.sql', 'function', 'public.cancel_session_with_audit(uuid)', (to_regprocedure('public.cancel_session_with_audit(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260823190500_atomic_waitlist_promotion.sql', 'function', 'public.promote_next_waitlist_player(uuid)', (to_regprocedure('public.promote_next_waitlist_player(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260824090000_restock_order_items.sql', 'column', 'public.orders.stock_restored', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'stock_restored')
UNION ALL
SELECT '20260824090000_restock_order_items.sql', 'function', 'public.restock_order_items(uuid)', (to_regprocedure('public.restock_order_items(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260824160000_flex_match_deuce_and_verify.sql', 'column', 'public.flex_match_results.result_deuce_format', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'flex_match_results' AND column_name = 'result_deuce_format')
UNION ALL
SELECT '20260824160000_flex_match_deuce_and_verify.sql', 'function', 'public.confirm_flex_match_result(uuid,boolean,text)', (to_regprocedure('public.confirm_flex_match_result(uuid,boolean,text)') IS NOT NULL)
UNION ALL
SELECT '20260824160000_flex_match_deuce_and_verify.sql', 'enum_type', 'public.flex_deuce_format', (to_regtype('public.flex_deuce_format') IS NOT NULL)
UNION ALL
SELECT '20260824160000_flex_match_deuce_and_verify.sql', 'enum_value', 'xp_reason:flex_honours', EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'xp_reason' AND e.enumlabel = 'flex_honours')
UNION ALL
SELECT '20260824160500_club_social_links_sponsors.sql', 'table', 'public.club_social_links', (to_regclass('public.club_social_links') IS NOT NULL)
UNION ALL
SELECT '20260824160500_club_social_links_sponsors.sql', 'table', 'public.club_sponsors_board', (to_regclass('public.club_sponsors_board') IS NOT NULL)
UNION ALL
SELECT '20260824160500_club_social_links_sponsors.sql', 'policy', 'club_social_links.club social links public read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_social_links' AND policyname = 'club social links public read')
UNION ALL
SELECT '20260824160500_club_social_links_sponsors.sql', 'policy', 'club_social_links.club social links admin write', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_social_links' AND policyname = 'club social links admin write')
UNION ALL
SELECT '20260824160500_club_social_links_sponsors.sql', 'policy', 'club_sponsors_board.club sponsors board read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_sponsors_board' AND policyname = 'club sponsors board read')
UNION ALL
SELECT '20260824160500_club_social_links_sponsors.sql', 'policy', 'club_sponsors_board.club sponsors board admin write', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_sponsors_board' AND policyname = 'club sponsors board admin write')
UNION ALL
SELECT '20260824160500_club_social_links_sponsors.sql', 'index', 'idx_club_social_links_club', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_social_links_club')
UNION ALL
SELECT '20260824160500_club_social_links_sponsors.sql', 'index', 'idx_club_sponsors_board_club', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_club_sponsors_board_club')
UNION ALL
SELECT '20260824161000_session_participant_positions.sql', 'column', 'public.session_participants.position', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'session_participants' AND column_name = 'position')
UNION ALL
SELECT '20260824161000_session_participant_positions.sql', 'index', 'idx_session_participants_position', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_session_participants_position')
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'table', 'public.session_participant_sides', (to_regclass('public.session_participant_sides') IS NOT NULL)
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'column', 'public.sessions.home_club_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'sessions' AND column_name = 'home_club_id')
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'function', 'public.assert_club_fixture(uuid,uuid)', (to_regprocedure('public.assert_club_fixture(uuid,uuid)') IS NOT NULL)
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'function', 'public.assign_club_side(uuid,uuid)', (to_regprocedure('public.assign_club_side(uuid,uuid)') IS NOT NULL)
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'function', 'public.trg_assign_club_side()', (to_regprocedure('public.trg_assign_club_side()') IS NOT NULL)
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'policy', 'session_participant_sides.participant_sides readable by signed in', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_participant_sides' AND policyname = 'participant_sides readable by signed in')
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'policy', 'session_participant_sides.participant_sides service manages', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_participant_sides' AND policyname = 'participant_sides service manages')
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'index', 'idx_sessions_home_club', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_sessions_home_club')
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'index', 'idx_sessions_away_club', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_sessions_away_club')
UNION ALL
SELECT '20260824200000_club_vs_club_fixtures.sql', 'trigger', 'trg_assign_club_side', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_assign_club_side' AND NOT tgisinternal)
UNION ALL
SELECT '20260824210000_spatial_nearby_venues.sql', 'function', 'public.get_nearby_venues_with_sessions(double precision,double precision,double precision)', (to_regprocedure('public.get_nearby_venues_with_sessions(double precision,double precision,double precision)') IS NOT NULL)
UNION ALL
SELECT '20260824210000_spatial_nearby_venues.sql', 'index', 'idx_venues_lat', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_venues_lat')
UNION ALL
SELECT '20260824210000_spatial_nearby_venues.sql', 'index', 'idx_venues_lng', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_venues_lng')
UNION ALL
SELECT '20260825030000_seed_kv_flex_season1.sql', 'function', 'public._seed_resolve_organizer()', (to_regprocedure('public._seed_resolve_organizer()') IS NOT NULL)
UNION ALL
SELECT '20260828120000_orders_payment_mode.sql', 'column', 'public.orders.payment_mode', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'payment_mode')
UNION ALL
SELECT '20260828120000_orders_payment_mode.sql', 'index', 'orders_payment_mode_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'orders_payment_mode_idx')
UNION ALL
SELECT '20260828140000_clubs_listing_kind.sql', 'column', 'public.clubs.listing_kind', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'clubs' AND column_name = 'listing_kind')
UNION ALL
SELECT '20260828140000_clubs_listing_kind.sql', 'index', 'clubs_listing_kind_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'clubs_listing_kind_idx')
UNION ALL
SELECT '20260828170000_orders_carrier.sql', 'column', 'public.orders.carrier', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'carrier')
UNION ALL
SELECT '20260828170000_orders_carrier.sql', 'column', 'public.orders.tracking_url', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'tracking_url')
UNION ALL
SELECT '20260830233000_fix_flex_notification_deep_links.sql', 'function', 'public.confirm_flex_match_result(uuid,boolean,text)', (to_regprocedure('public.confirm_flex_match_result(uuid,boolean,text)') IS NOT NULL)
UNION ALL
SELECT '20260830233000_fix_flex_notification_deep_links.sql', 'function', 'public.tg_organizer_payout_paid_notify()', (to_regprocedure('public.tg_organizer_payout_paid_notify()') IS NOT NULL)
UNION ALL
SELECT '20260830233000_fix_flex_notification_deep_links.sql', 'function', 'public.support_after_message()', (to_regprocedure('public.support_after_message()') IS NOT NULL)
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'table', 'public.league_team_players', (to_regclass('public.league_team_players') IS NOT NULL)
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'table', 'public.league_fixture_squads', (to_regclass('public.league_fixture_squads') IS NOT NULL)
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'column', 'public.league_fixtures.home_squad_locked_at', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'league_fixtures' AND column_name = 'home_squad_locked_at')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'function', 'public.is_league_team_captain(uuid,uuid)', (to_regprocedure('public.is_league_team_captain(uuid,uuid)') IS NOT NULL)
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'function', 'public.is_league_team_organizer(uuid,uuid)', (to_regprocedure('public.is_league_team_organizer(uuid,uuid)') IS NOT NULL)
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'function', 'public.league_squad_lock_window()', (to_regprocedure('public.league_squad_lock_window()') IS NOT NULL)
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'function', 'public.tg_league_fixture_squads_guard()', (to_regprocedure('public.tg_league_fixture_squads_guard()') IS NOT NULL)
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'function', 'public.lock_league_fixture_squad(uuid,uuid)', (to_regprocedure('public.lock_league_fixture_squad(uuid,uuid)') IS NOT NULL)
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'policy', 'league_team_players.league roster read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_team_players' AND policyname = 'league roster read')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'policy', 'league_team_players.league roster captain writes', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_team_players' AND policyname = 'league roster captain writes')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'policy', 'league_team_players.league roster self leave', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_team_players' AND policyname = 'league roster self leave')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'policy', 'league_fixture_squads.league squads read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_fixture_squads' AND policyname = 'league squads read')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'policy', 'league_fixture_squads.league squads captain writes', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_fixture_squads' AND policyname = 'league squads captain writes')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'index', 'league_team_players_shirt_uniq', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_team_players_shirt_uniq')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'index', 'league_team_players_team_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_team_players_team_idx')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'index', 'league_team_players_user_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_team_players_user_idx')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'index', 'league_fixture_squads_fixture_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_fixture_squads_fixture_idx')
UNION ALL
SELECT '20260831050000_league_team_roster_and_squad_lock.sql', 'trigger', 'league_fixture_squads_guard', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'league_fixture_squads_guard' AND NOT tgisinternal)
UNION ALL
SELECT '20260831060000_league_match_events.sql', 'table', 'public.league_match_events', (to_regclass('public.league_match_events') IS NOT NULL)
UNION ALL
SELECT '20260831060000_league_match_events.sql', 'function', 'public.tg_league_match_events_guard()', (to_regprocedure('public.tg_league_match_events_guard()') IS NOT NULL)
UNION ALL
SELECT '20260831060000_league_match_events.sql', 'policy', 'league_match_events.league match events read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_match_events' AND policyname = 'league match events read')
UNION ALL
SELECT '20260831060000_league_match_events.sql', 'policy', 'league_match_events.league match events organizer writes', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_match_events' AND policyname = 'league match events organizer writes')
UNION ALL
SELECT '20260831060000_league_match_events.sql', 'index', 'league_match_events_fixture_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_match_events_fixture_idx')
UNION ALL
SELECT '20260831060000_league_match_events.sql', 'index', 'league_match_events_user_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_match_events_user_idx')
UNION ALL
SELECT '20260831060000_league_match_events.sql', 'trigger', 'league_match_events_guard', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'league_match_events_guard' AND NOT tgisinternal)
UNION ALL
SELECT '20260831060000_league_match_events.sql', 'enum_type', 'public.league_match_event_kind', (to_regtype('public.league_match_event_kind') IS NOT NULL)
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'table', 'public.league_mvp_votes', (to_regclass('public.league_mvp_votes') IS NOT NULL)
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'column', 'public.league_fixtures.sheet_status', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'league_fixtures' AND column_name = 'sheet_status')
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'function', 'public.tg_league_match_events_sheet_lock()', (to_regprocedure('public.tg_league_match_events_sheet_lock()') IS NOT NULL)
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'function', 'public.confirm_league_match_sheet(uuid)', (to_regprocedure('public.confirm_league_match_sheet(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'function', 'public.dispute_league_match_sheet(uuid,text)', (to_regprocedure('public.dispute_league_match_sheet(uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'function', 'public.tg_league_mvp_votes_guard()', (to_regprocedure('public.tg_league_mvp_votes_guard()') IS NOT NULL)
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'policy', 'league_mvp_votes.league mvp read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_mvp_votes' AND policyname = 'league mvp read')
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'policy', 'league_mvp_votes.league mvp vote own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_mvp_votes' AND policyname = 'league mvp vote own')
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'policy', 'league_mvp_votes.league mvp change own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_mvp_votes' AND policyname = 'league mvp change own')
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'policy', 'league_mvp_votes.league mvp withdraw own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'league_mvp_votes' AND policyname = 'league mvp withdraw own')
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'index', 'league_fixtures_sheet_status_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_fixtures_sheet_status_idx')
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'index', 'league_mvp_votes_fixture_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_mvp_votes_fixture_idx')
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'index', 'league_mvp_votes_candidate_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_mvp_votes_candidate_idx')
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'trigger', 'league_match_events_sheet_lock', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'league_match_events_sheet_lock' AND NOT tgisinternal)
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'trigger', 'league_mvp_votes_guard', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'league_mvp_votes_guard' AND NOT tgisinternal)
UNION ALL
SELECT '20260831070000_league_sheet_confirmation_and_mvp.sql', 'enum_type', 'public.league_sheet_status', (to_regtype('public.league_sheet_status') IS NOT NULL)
UNION ALL
SELECT '20260831080000_league_fixture_postponement.sql', 'column', 'public.league_fixtures.postpone_requested_by', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'league_fixtures' AND column_name = 'postpone_requested_by')
UNION ALL
SELECT '20260831080000_league_fixture_postponement.sql', 'function', 'public.request_league_fixture_postponement(uuid,text)', (to_regprocedure('public.request_league_fixture_postponement(uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260831080000_league_fixture_postponement.sql', 'function', 'public.tg_league_fixtures_reschedule()', (to_regprocedure('public.tg_league_fixtures_reschedule()') IS NOT NULL)
UNION ALL
SELECT '20260831080000_league_fixture_postponement.sql', 'index', 'league_fixtures_postpone_pending_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'league_fixtures_postpone_pending_idx')
UNION ALL
SELECT '20260831080000_league_fixture_postponement.sql', 'trigger', 'league_fixtures_reschedule', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'league_fixtures_reschedule' AND NOT tgisinternal)
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'table', 'public.club_join_requests', (to_regclass('public.club_join_requests') IS NOT NULL)
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'column', 'public.clubs.join_policy', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'clubs' AND column_name = 'join_policy')
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'function', 'public.tg_clubs_sync_recruiting()', (to_regprocedure('public.tg_clubs_sync_recruiting()') IS NOT NULL)
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'function', 'public.tg_club_join_requests_guard()', (to_regprocedure('public.tg_club_join_requests_guard()') IS NOT NULL)
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'function', 'public.approve_club_join_request(uuid)', (to_regprocedure('public.approve_club_join_request(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'policy', 'club_join_requests.club join requests read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_join_requests' AND policyname = 'club join requests read')
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'policy', 'club_join_requests.club join requests ask', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_join_requests' AND policyname = 'club join requests ask')
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'policy', 'club_join_requests.club join requests decide', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_join_requests' AND policyname = 'club join requests decide')
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'index', 'club_join_requests_one_open', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'club_join_requests_one_open')
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'index', 'club_join_requests_club_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'club_join_requests_club_idx')
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'index', 'club_join_requests_user_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'club_join_requests_user_idx')
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'trigger', 'clubs_sync_recruiting', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'clubs_sync_recruiting' AND NOT tgisinternal)
UNION ALL
SELECT '20260831090000_club_join_requests.sql', 'trigger', 'club_join_requests_guard', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'club_join_requests_guard' AND NOT tgisinternal)
UNION ALL
SELECT '20260901010000_league_event_substitution.sql', 'enum_value', 'league_match_event_kind:substitution', EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'league_match_event_kind' AND e.enumlabel = 'substitution')
UNION ALL
SELECT '20260901020000_concurrency_and_season_integrity.sql', 'function', 'public.confirm_league_match_sheet(uuid)', (to_regprocedure('public.confirm_league_match_sheet(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260901020000_concurrency_and_season_integrity.sql', 'function', 'public.guard_league_season_entry_fee_update()', (to_regprocedure('public.guard_league_season_entry_fee_update()') IS NOT NULL)
UNION ALL
SELECT '20260901020000_concurrency_and_season_integrity.sql', 'trigger', 'guard_league_season_entry_fee_update', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'guard_league_season_entry_fee_update' AND NOT tgisinternal)
UNION ALL
SELECT '20260901030000_flex_doubles_rls_and_play_format.sql', 'column', 'public.leagues.play_format', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leagues' AND column_name = 'play_format')
UNION ALL
SELECT '20260901030000_flex_doubles_rls_and_play_format.sql', 'policy', 'flex_matches.flex_matches side or organizer update', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flex_matches' AND policyname = 'flex_matches side or organizer update')
UNION ALL
SELECT '20260901030000_flex_doubles_rls_and_play_format.sql', 'policy', 'flex_match_results.flex_match_results reporter insert', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flex_match_results' AND policyname = 'flex_match_results reporter insert')
UNION ALL
SELECT '20260901030000_flex_doubles_rls_and_play_format.sql', 'policy', 'flex_match_results.flex_match_results opponent or organizer update', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flex_match_results' AND policyname = 'flex_match_results opponent or organizer update')
UNION ALL
SELECT '20260901040000_flex_club_affiliation_and_league_formats.sql', 'column', 'public.flex_players.club_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'flex_players' AND column_name = 'club_id')
UNION ALL
SELECT '20260901040000_flex_club_affiliation_and_league_formats.sql', 'function', 'public.tg_flex_players_club_affiliation()', (to_regprocedure('public.tg_flex_players_club_affiliation()') IS NOT NULL)
UNION ALL
SELECT '20260901040000_flex_club_affiliation_and_league_formats.sql', 'function', 'public.tg_flex_result_club_rankings()', (to_regprocedure('public.tg_flex_result_club_rankings()') IS NOT NULL)
UNION ALL
SELECT '20260901040000_flex_club_affiliation_and_league_formats.sql', 'index', 'flex_players_club_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'flex_players_club_idx')
UNION ALL
SELECT '20260901040000_flex_club_affiliation_and_league_formats.sql', 'trigger', 'flex_players_club_affiliation', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'flex_players_club_affiliation' AND NOT tgisinternal)
UNION ALL
SELECT '20260901040000_flex_club_affiliation_and_league_formats.sql', 'trigger', 'flex_result_club_rankings', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'flex_result_club_rankings' AND NOT tgisinternal)
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'table', 'public.flex_club_representation_requests', (to_regclass('public.flex_club_representation_requests') IS NOT NULL)
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'column', 'public.flex_players.representation_status', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'flex_players' AND column_name = 'representation_status')
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'function', 'public.tg_flex_players_representation_state()', (to_regprocedure('public.tg_flex_players_representation_state()') IS NOT NULL)
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'function', 'public.tg_flex_representation_freeze()', (to_regprocedure('public.tg_flex_representation_freeze()') IS NOT NULL)
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'function', 'public.tg_flex_club_representation_requests_touch()', (to_regprocedure('public.tg_flex_club_representation_requests_touch()') IS NOT NULL)
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'policy', 'flex_club_representation_requests.flex repr player reads own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flex_club_representation_requests' AND policyname = 'flex repr player reads own')
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'policy', 'flex_club_representation_requests.flex repr club members read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flex_club_representation_requests' AND policyname = 'flex repr club members read')
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'index', 'flex_players_representation_state_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'flex_players_representation_state_idx')
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'trigger', 'flex_players_representation_state', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'flex_players_representation_state' AND NOT tgisinternal)
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'trigger', 'flex_representation_freeze', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'flex_representation_freeze' AND NOT tgisinternal)
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'trigger', 'flex_club_representation_requests_touch', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'flex_club_representation_requests_touch' AND NOT tgisinternal)
UNION ALL
SELECT '20260902010000_flex_club_representation_states.sql', 'enum_type', 'public.flex_representation_state', (to_regtype('public.flex_representation_state') IS NOT NULL)
UNION ALL
SELECT '20260903010000_league_teams_club_id.sql', 'column', 'public.league_teams.club_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'league_teams' AND column_name = 'club_id')
UNION ALL
SELECT '20260903010000_league_teams_club_id.sql', 'index', 'idx_league_teams_club_id', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_league_teams_club_id')
UNION ALL
SELECT '20260903020200_membership_plan_disclosures.sql', 'column', 'public.club_membership_plans.recipient', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'club_membership_plans' AND column_name = 'recipient')
UNION ALL
SELECT '20260903020200_membership_plan_disclosures.sql', 'column', 'public.club_membership_plans.refund_policy', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'club_membership_plans' AND column_name = 'refund_policy')
UNION ALL
SELECT '20260903020200_membership_plan_disclosures.sql', 'column', 'public.club_membership_plans.cancellation_policy', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'club_membership_plans' AND column_name = 'cancellation_policy')
UNION ALL
SELECT '20260903020200_membership_plan_disclosures.sql', 'column', 'public.club_membership_plans.expiry_rule', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'club_membership_plans' AND column_name = 'expiry_rule')
UNION ALL
SELECT '20260903020200_membership_plan_disclosures.sql', 'policy', 'club_membership_plans.plans_disclosure_read_active_or_admin', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_membership_plans' AND policyname = 'plans_disclosure_read_active_or_admin')
UNION ALL
SELECT '20260903020300_wizard_drafts.sql', 'table', 'public.wizard_drafts', (to_regclass('public.wizard_drafts') IS NOT NULL)
UNION ALL
SELECT '20260903020300_wizard_drafts.sql', 'function', 'public.tg_touch_wizard_draft()', (to_regprocedure('public.tg_touch_wizard_draft()') IS NOT NULL)
UNION ALL
SELECT '20260903020300_wizard_drafts.sql', 'policy', 'wizard_drafts.wizard_drafts_select_author', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wizard_drafts' AND policyname = 'wizard_drafts_select_author')
UNION ALL
SELECT '20260903020300_wizard_drafts.sql', 'policy', 'wizard_drafts.wizard_drafts_insert_author', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wizard_drafts' AND policyname = 'wizard_drafts_insert_author')
UNION ALL
SELECT '20260903020300_wizard_drafts.sql', 'policy', 'wizard_drafts.wizard_drafts_update_author', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wizard_drafts' AND policyname = 'wizard_drafts_update_author')
UNION ALL
SELECT '20260903020300_wizard_drafts.sql', 'policy', 'wizard_drafts.wizard_drafts_delete_author', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wizard_drafts' AND policyname = 'wizard_drafts_delete_author')
UNION ALL
SELECT '20260903020300_wizard_drafts.sql', 'index', 'wizard_drafts_expiry_idx', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'wizard_drafts_expiry_idx')
UNION ALL
SELECT '20260903020300_wizard_drafts.sql', 'trigger', 'trg_wizard_drafts_touch', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_wizard_drafts_touch' AND NOT tgisinternal)
UNION ALL
SELECT '20260903020400_playbook_completion.sql', 'table', 'public.playbook_completion', (to_regclass('public.playbook_completion') IS NOT NULL)
UNION ALL
SELECT '20260903020400_playbook_completion.sql', 'function', 'public.tg_touch_playbook_completion()', (to_regprocedure('public.tg_touch_playbook_completion()') IS NOT NULL)
UNION ALL
SELECT '20260903020400_playbook_completion.sql', 'policy', 'playbook_completion.playbook_completion_select_self', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'playbook_completion' AND policyname = 'playbook_completion_select_self')
UNION ALL
SELECT '20260903020400_playbook_completion.sql', 'policy', 'playbook_completion.playbook_completion_insert_self', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'playbook_completion' AND policyname = 'playbook_completion_insert_self')
UNION ALL
SELECT '20260903020400_playbook_completion.sql', 'policy', 'playbook_completion.playbook_completion_update_self', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'playbook_completion' AND policyname = 'playbook_completion_update_self')
UNION ALL
SELECT '20260903020400_playbook_completion.sql', 'trigger', 'trg_playbook_completion_touch', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_playbook_completion_touch' AND NOT tgisinternal)
UNION ALL
SELECT '20260903020500_season_close_scheduler.sql', 'table', 'public.season_close_jobs', (to_regclass('public.season_close_jobs') IS NOT NULL)
UNION ALL
SELECT '20260903020500_season_close_scheduler.sql', 'function', 'public.enqueue_season_close_job(uuid,text)', (to_regprocedure('public.enqueue_season_close_job(uuid,text)') IS NOT NULL)
UNION ALL
SELECT '20260903020500_season_close_scheduler.sql', 'function', 'public.claim_season_close_job(text)', (to_regprocedure('public.claim_season_close_job(text)') IS NOT NULL)
UNION ALL
SELECT '20260903020500_season_close_scheduler.sql', 'index', 'idx_season_close_jobs_pending', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_season_close_jobs_pending')
UNION ALL
SELECT '20260903020600_tournament_origin.sql', 'column', 'public.tournaments.origin_type', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tournaments' AND column_name = 'origin_type')
UNION ALL
SELECT '20260903020700_tournament_match_disputes.sql', 'column', 'public.tournament_matches.dispute_status', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tournament_matches' AND column_name = 'dispute_status')
UNION ALL
SELECT '20260903020700_tournament_match_disputes.sql', 'index', 'idx_tm_dispute_status', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_tm_dispute_status')
UNION ALL
SELECT '20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql', 'function', 'public.xp_to_reward_points()', (to_regprocedure('public.xp_to_reward_points()') IS NOT NULL)
UNION ALL
SELECT '20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql', 'function', 'public.xp_events_apply_boost()', (to_regprocedure('public.xp_events_apply_boost()') IS NOT NULL)
UNION ALL
SELECT '20260904010000_profile_no_show_security_definer_rpc.sql', 'function', 'public.get_user_no_show_participant_ids(uuid[])', (to_regprocedure('public.get_user_no_show_participant_ids(uuid[])') IS NOT NULL)
UNION ALL
SELECT '20260904010000_profile_no_show_security_definer_rpc.sql', 'function', 'public.get_player_no_show_count(uuid)', (to_regprocedure('public.get_player_no_show_count(uuid)') IS NOT NULL)
UNION ALL
SELECT '20260904020100_season_close_jobs_rls.sql', 'policy', 'season_close_jobs.season_close_jobs_service_role_all', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'season_close_jobs' AND policyname = 'season_close_jobs_service_role_all')
UNION ALL
SELECT '20260904020100_season_close_jobs_rls.sql', 'policy', 'season_close_jobs.season_close_jobs_admin_all', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'season_close_jobs' AND policyname = 'season_close_jobs_admin_all')
UNION ALL
SELECT '20260904030000_honours_ledger.sql', 'table', 'public.honours_ledger', (to_regclass('public.honours_ledger') IS NOT NULL)
UNION ALL
SELECT '20260904030000_honours_ledger.sql', 'function', 'public.record_honours(uuid,integer,text,text,uuid,jsonb)', (to_regprocedure('public.record_honours(uuid,integer,text,text,uuid,jsonb)') IS NOT NULL)
UNION ALL
SELECT '20260904030000_honours_ledger.sql', 'policy', 'honours_ledger.honours_ledger_read_own', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'honours_ledger' AND policyname = 'honours_ledger_read_own')
UNION ALL
SELECT '20260904030000_honours_ledger.sql', 'policy', 'honours_ledger.honours_ledger_staff_read_all', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'honours_ledger' AND policyname = 'honours_ledger_staff_read_all')
UNION ALL
SELECT '20260904030000_honours_ledger.sql', 'index', 'idx_honours_ledger_user_id', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_honours_ledger_user_id')
UNION ALL
SELECT '20260904030000_honours_ledger.sql', 'index', 'idx_honours_ledger_created_at', EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_honours_ledger_created_at')
UNION ALL
SELECT '20260904030200_session_co_hosts.sql', 'table', 'public.session_co_hosts', (to_regclass('public.session_co_hosts') IS NOT NULL)
UNION ALL
SELECT '20260904030200_session_co_hosts.sql', 'policy', 'session_co_hosts.session_co_hosts_read', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_co_hosts' AND policyname = 'session_co_hosts_read')
UNION ALL
SELECT '20260904030200_session_co_hosts.sql', 'policy', 'session_co_hosts.session_co_hosts_host_manage', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_co_hosts' AND policyname = 'session_co_hosts_host_manage');
