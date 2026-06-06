
-- 1. session_dm_messages: allow recipient (participant_user_id), host, and admin to SELECT.
DROP POLICY IF EXISTS "Session DMs visible to sender or recipient" ON public.session_dm_messages;
DROP POLICY IF EXISTS "sdm_select_thread" ON public.session_dm_messages;
CREATE POLICY "sdm_select_thread"
  ON public.session_dm_messages
  FOR SELECT TO authenticated
  USING (
    sender_id = auth.uid()
    OR participant_user_id = auth.uid()
    OR public.is_session_host(session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

-- 2. xp_events: remove client INSERT path. All writes go through SECURITY DEFINER
--    award_xp() (called server-side / by triggers).
DROP POLICY IF EXISTS "xp_events insert self" ON public.xp_events;
REVOKE INSERT, UPDATE, DELETE ON public.xp_events FROM anon, authenticated;

-- 3. Revoke EXECUTE on internal trigger / admin / cron SECURITY DEFINER functions
--    from anon + authenticated. These are never meant to be called as RPCs.
DO $$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.assign_participant_reference()',
    'public.assign_payment_reference()',
    'public.club_members_count_sync()',
    'public.clubs_after_insert()',
    'public.create_notification(uuid,text,text,text,text)',
    'public.create_profile_private()',
    'public.dm_touch_thread()',
    'public.handle_new_user()',
    'public.log_feature_flag_change()',
    'public.log_store_change()',
    'public.orders_recompute_totals()',
    'public.process_scheduled_store_publishes()',
    'public.process_session_chat_archives()',
    'public.promote_waitlist()',
    'public.purge_expired_albums()',
    'public.refresh_venue_signals()',
    'public.send_weekly_plan_reminders()',
    'public.support_after_message()',
    'public.support_auto_grant_admin()',
    'public.tg_notify_dm_recipient()',
    'public.tg_notify_host_on_payment_submit()',
    'public.tg_sync_chat_status_on_session()',
    'public.touch_last_activity()',
    'public.tournament_match_advance_winner()',
    'public.tournament_match_settle()',
    'public.tournament_mvp_resolve()',
    'public.xp_on_mvp()',
    'public.xp_on_participant_change()',
    'public.xp_on_prayer()',
    'public.xp_on_session_hosted()',
    'public.xp_to_reward_points()',
    'public.award_xp(uuid,integer,public.xp_reason,text,uuid,jsonb)',
    'public.award_xp_on_plan_complete()',
    'public._notif_category_allowed(uuid,public.notification_category)',
    'public.admin_broadcast_notification(text,text,text)',
    'public.enqueue_notification(uuid,public.notification_category,text,text,text,text,text,smallint,uuid,jsonb)',
    'public.gen_participant_reference(uuid)',
    'public.diagnostics_table_grants()'
  ]
  LOOP
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXCEPTION WHEN undefined_function OR undefined_object THEN
      NULL;
    END;
  END LOOP;
END $$;
