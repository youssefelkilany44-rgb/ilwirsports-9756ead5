# RLS usage inventory (zero-policy tables)
Generated: 2026-06-10T18:59:44.420Z
Total: 106

## FRONTEND_USED (33)

- dm_message_reactions
- dm_messages
- dm_reads
- dm_threads
- email_send_log
- email_send_state
- email_unsubscribe_tokens
- fcm_tokens
- fcm_topic_subscriptions
- feature_flags
- gallery_comments
- gallery_likes
- notification_history
- participant_payments
- profiles_private
- push_campaigns
- pwa_install_config
- pwa_install_events
- pwa_user_install
- reports
- session_chat_messages
- session_chat_reactions
- session_chat_reads
- session_dm_messages
- session_dm_reads
- support_messages
- support_threads
- suppressed_emails
- tournament_mvp_votes
- tournament_teams
- user_blocks
- user_custom_achievements
- user_sport_prefs

## API_USED (60)

- achievements
- admin_audit_log
- admin_email_alerts
- admin_invites
- admin_preview_prefs
- attendance_audit_log
- auth_event_log
- club_announcements
- club_rankings
- country_sports
- deep_link_test_events
- dua_bookmarks
- eta_predictions
- invite_short_codes
- mvp_audit_log
- notification_campaigns
- notification_deliveries
- payment_audit_logs
- payment_message_reports
- payment_messages
- payment_refund_events
- payment_scan_analytics
- plan_item_completions
- player_shares
- preview_cart_items
- preview_carts
- preview_order_items
- preview_orders
- reminder_events
- reward_points_ledger
- reward_unlocks
- scan_audit_log
- session_access_requests
- session_change_log
- session_email_dispatches
- session_invite_joins
- session_invites
- session_mvp_awards
- session_poll_votes
- session_polls
- session_views
- share_referral_joins
- shipping_rates
- store_audit_log
- store_collections
- store_deployment
- store_homepage_sections
- store_versions
- user_achievements
- user_deen_settings
- user_favorite_venues
- user_follows
- user_suspensions
- venue_sports
- venues
- verification_events
- weekly_milestone_unlocks
- weekly_plans
- wishlists
- xp_events

## ADMIN_ONLY (4)

- branding_assets
- feature_flag_history
- push_subscriptions
- splash_config

## SERVICE_ROLE_ONLY (1)

- app_secrets

## RPC_ONLY (8)

- ai_coach_snapshots
- discount_codes
- product_xp_rules
- reserved_slugs
- session_memories
- session_qr_nonces
- session_qr_scan_attempts
- storage_cleanup_audit

## DEPRECATED (0)

_none_

## Policy decision guide
- FRONTEND_USED / API_USED → **policy required** (scope to owner / relationship).
- ADMIN_ONLY → policy only if reached as the signed-in admin; otherwise route via SECURITY DEFINER RPC.
- SERVICE_ROLE_ONLY / RPC_ONLY → **no client policy**. Current zero-policy + service_role GRANT is correct.
- DEPRECATED → schedule drop migration; do not paper over with a policy.