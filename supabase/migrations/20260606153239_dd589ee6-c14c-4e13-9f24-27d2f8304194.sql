
DO $$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.award_session_mvp(uuid,uuid)',
    'public.claim_receipt_ocr(uuid)',
    'public.close_session_poll(uuid)',
    'public.deploy_store_live(text,text)',
    'public.get_or_create_dm_thread(uuid)',
    'public.get_session_qr_token(uuid)',
    'public.get_venue_activity_counts(uuid[])',
    'public.host_confirm_venue_payment(uuid,uuid)',
    'public.host_delete_message(uuid)',
    'public.host_end_chat(uuid)',
    'public.host_lock_chat(uuid)',
    'public.host_moderate_participant(uuid,uuid,text,text)',
    'public.host_pin_message(uuid,boolean)',
    'public.host_revoke_qr(uuid,uuid)',
    'public.host_unlock_chat(uuid,integer)',
    'public.issue_qr_nonce(uuid)',
    'public.join_session(uuid)',
    'public.log_mvp_suggestion_view(uuid,uuid[])',
    'public.log_verification_event(uuid,uuid,text,text,text,jsonb)',
    'public.mark_notification_opened(uuid)',
    'public.record_player_share(uuid,text,text,text,text)',
    'public.record_share_referral(text,uuid)',
    'public.redeem_session_invite(text)',
    'public.refresh_venue_signals()',
    'public.refresh_venue_signals(text)',
    'public.restore_album(uuid)',
    'public.revoke_session_mvp(uuid,uuid)',
    'public.rollback_store_version(uuid)',
    'public.soft_delete_album(uuid)',
    'public.suggest_mvp_candidates(uuid)',
    'public.venue_signals_run_alert()',
    'public.verification_stats(uuid)',
    'public.verify_qr_scan(uuid,text,uuid)',
    'public.verify_session_qr_token(uuid,text)'
  ]
  LOOP
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', fn);
    EXCEPTION WHEN undefined_function OR undefined_object THEN
      NULL;
    END;
  END LOOP;
END $$;
