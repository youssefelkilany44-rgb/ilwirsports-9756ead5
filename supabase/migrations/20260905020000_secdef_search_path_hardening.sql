-- Migration: 20260905020000_secdef_search_path_hardening.sql
-- Description: Pins search_path to 'public, pg_temp' on 30 SECURITY DEFINER functions.
-- Surface: Privilege-escalation hardening across database functions.
-- Band: Agent 2 Admin Lane (...02xxxx)
--
-- PROPOSED ONLY — DO NOT APPLY TO LIVE DATABASE WITHOUT OWNER APPROVAL.
--
-- In PostgreSQL, SECURITY DEFINER functions execute with the privileges of their owner (typically postgres).
-- Without an explicit search_path, malicious users with CREATE privileges on schemas can override objects
-- resolved by the function. Pinned search_path='public, pg_temp' prevents search_path hijacking.

-- 1. Notifications
ALTER FUNCTION IF EXISTS public.create_notification(uuid, text, text, text, text)
  SET search_path = public, pg_temp;

-- 2. Orders recompute
ALTER FUNCTION IF EXISTS public.orders_recompute_totals()
  SET search_path = public, pg_temp;

-- 3. Client error reporting
ALTER FUNCTION IF EXISTS public.report_client_error(text, text, text, text, text, text, jsonb, text)
  SET search_path = public, pg_temp;

-- 4. Session invites
ALTER FUNCTION IF EXISTS public.redeem_session_invite(text)
  SET search_path = public, pg_temp;

-- 5. Profile private trigger
ALTER FUNCTION IF EXISTS public.create_profile_private()
  SET search_path = public, pg_temp;

-- 6. Session unlock check
ALTER FUNCTION IF EXISTS public.is_session_unlocked(uuid, uuid)
  SET search_path = public, pg_temp;

-- 7. Store deployment
ALTER FUNCTION IF EXISTS public.deploy_store_live(text, text)
  SET search_path = public, pg_temp;

-- 8. Store version rollback
ALTER FUNCTION IF EXISTS public.rollback_store_version(uuid)
  SET search_path = public, pg_temp;

-- 9. Scheduled store publishes
ALTER FUNCTION IF EXISTS public.process_scheduled_store_publishes()
  SET search_path = public, pg_temp;

-- 10. Venue payment host confirmation
ALTER FUNCTION IF EXISTS public.host_confirm_venue_payment(uuid, uuid)
  SET search_path = public, pg_temp;

-- 11. Player share recording
ALTER FUNCTION IF EXISTS public.record_player_share(uuid, text, text, text, text)
  SET search_path = public, pg_temp;

-- 12. Session QR token generation
ALTER FUNCTION IF EXISTS public.get_session_qr_token(uuid)
  SET search_path = public, pg_temp;

-- 13. Session QR token verification
ALTER FUNCTION IF EXISTS public.verify_session_qr_token(uuid, text)
  SET search_path = public, pg_temp;

-- 14. Storage orphan collection
ALTER FUNCTION IF EXISTS public.storage_collect_orphans()
  SET search_path = public, pg_temp;

-- 15. Storage purge check
ALTER FUNCTION IF EXISTS public.storage_due_for_purge(int)
  SET search_path = public, pg_temp;

-- 16. Storage mark purged
ALTER FUNCTION IF EXISTS public.storage_mark_purged(uuid, text)
  SET search_path = public, pg_temp;

-- 17. Venue activity counts
ALTER FUNCTION IF EXISTS public.get_venue_activity_counts(uuid[], uuid)
  SET search_path = public, pg_temp;

-- 18. Realtime topic authorization
ALTER FUNCTION IF EXISTS public.realtime_topic_authorized(text)
  SET search_path = public, pg_temp;

-- 19. Card referral recording
ALTER FUNCTION IF EXISTS public.record_card_referral(text)
  SET search_path = public, pg_temp;

-- 20. Card referral counts
ALTER FUNCTION IF EXISTS public.get_card_referral_count(uuid)
  SET search_path = public, pg_temp;

-- 21. Top card referrers
ALTER FUNCTION IF EXISTS public.get_top_card_referrers(text, int)
  SET search_path = public, pg_temp;

-- 22. Active membership tier resolution
ALTER FUNCTION IF EXISTS public.get_active_membership_tier(uuid)
  SET search_path = public, pg_temp;

-- 23. Admin membership listing
ALTER FUNCTION IF EXISTS public.admin_list_memberships(text, text, text, integer, integer)
  SET search_path = public, pg_temp;

-- 24. Admin membership revocation
ALTER FUNCTION IF EXISTS public.admin_revoke_membership(uuid, public.membership_tier, boolean, text)
  SET search_path = public, pg_temp;

-- 25. Membership autorenew cancellation
ALTER FUNCTION IF EXISTS public.cancel_membership_autorenew(public.membership_tier)
  SET search_path = public, pg_temp;

-- 26. Admin membership KPIs
ALTER FUNCTION IF EXISTS public.admin_membership_kpis()
  SET search_path = public, pg_temp;

-- 27. Auto grant referral memberships
ALTER FUNCTION IF EXISTS public.auto_grant_referral_memberships(integer, integer)
  SET search_path = public, pg_temp;

-- 28. Profile display tier sync
ALTER FUNCTION IF EXISTS public.sync_profile_display_tier(uuid)
  SET search_path = public, pg_temp;

-- 29. Membership display tier sync trigger
ALTER FUNCTION IF EXISTS public.trg_memberships_sync_display_tier()
  SET search_path = public, pg_temp;

-- 30. Participant payment update guard trigger
ALTER FUNCTION IF EXISTS public.guard_participant_payment_update()
  SET search_path = public, pg_temp;
