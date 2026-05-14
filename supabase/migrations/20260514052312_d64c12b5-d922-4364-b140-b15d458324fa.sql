-- 1. Fix SECURITY DEFINER view linter ERROR
ALTER VIEW public.reward_points_balance SET (security_invoker = true);

-- 2. Revoke EXECUTE on trigger-only / admin-only / cron-only SECURITY DEFINER
--    functions from anon and authenticated. These are either:
--    a) called only by triggers (which run as table owner — EXECUTE not needed),
--    b) admin/cron-only (called via service_role or pg_cron).
--    RLS-helper functions (has_role, is_*, can_access_*, is_*_unlocked,
--    has_session_invite, is_suspended) and explicit user-callable RPCs
--    (join_session, redeem_session_invite, get_session_by_invite_token,
--    issue_qr_nonce, verify_qr_scan, claim_receipt_ocr, close_session_poll,
--    log_verification_event, verification_stats, create_notification,
--    report_client_error) keep their grants.
DO $$
DECLARE
  fn text;
  sigs text[];
  s text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    -- trigger-only
    'touch_feature_flags','touch_updated_at','reward_unlocks_set_expiry',
    'create_profile_private','handle_new_user',
    'promote_waitlist','clubs_after_insert','club_members_count_sync',
    'xp_event_set_category','xp_to_reward_points',
    'xp_on_prayer','xp_on_session_hosted','xp_on_participant_change','xp_on_mvp',
    'award_xp_on_plan_complete',
    'tournament_match_settle','tournament_match_advance_winner','tournament_mvp_resolve',
    'orders_recompute_totals',
    'assign_participant_reference','assign_payment_reference',
    -- admin/cron-only
    'send_weekly_plan_reminders','admin_broadcast_notification',
    -- internal helpers
    'award_xp','gen_participant_reference'
  ] LOOP
    SELECT array_agg(p.oid::regprocedure::text) INTO sigs
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = fn;
    IF sigs IS NOT NULL THEN
      FOREACH s IN ARRAY sigs LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon, authenticated, public', s);
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- 3. Feature flag change history
CREATE TABLE IF NOT EXISTS public.feature_flag_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feature_key text NOT NULL,
  action text NOT NULL,
  previous jsonb,
  next jsonb,
  changed_by uuid,
  changed_by_email text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS feature_flag_history_key_idx
  ON public.feature_flag_history (feature_key, changed_at DESC);

ALTER TABLE public.feature_flag_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ffh admin read" ON public.feature_flag_history;
CREATE POLICY "ffh admin read"
  ON public.feature_flag_history FOR SELECT
  TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'super_admin'::app_role));

-- No INSERT/UPDATE/DELETE policies — writes happen via SECURITY DEFINER trigger only.

CREATE OR REPLACE FUNCTION public.log_feature_flag_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _email text;
  _act text;
BEGIN
  IF TG_OP = 'INSERT' THEN _act := 'create';
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.enabled IS DISTINCT FROM NEW.enabled THEN
      _act := CASE WHEN NEW.enabled THEN 'enable' ELSE 'disable' END;
    ELSE _act := 'edit';
    END IF;
  ELSE _act := 'delete';
  END IF;

  BEGIN
    SELECT u.email INTO _email FROM auth.users u WHERE u.id = COALESCE(NEW.updated_by, OLD.updated_by);
  EXCEPTION WHEN others THEN _email := NULL;
  END;

  INSERT INTO public.feature_flag_history(
    feature_key, action, previous, next, changed_by, changed_by_email
  ) VALUES (
    COALESCE(NEW.key, OLD.key),
    _act,
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END,
    COALESCE(NEW.updated_by, OLD.updated_by),
    _email
  );
  RETURN NULL;
END $$;

REVOKE EXECUTE ON FUNCTION public.log_feature_flag_change() FROM anon, authenticated, public;

DROP TRIGGER IF EXISTS feature_flags_history ON public.feature_flags;
CREATE TRIGGER feature_flags_history
  AFTER INSERT OR UPDATE OR DELETE ON public.feature_flags
  FOR EACH ROW EXECUTE FUNCTION public.log_feature_flag_change();

ALTER PUBLICATION supabase_realtime ADD TABLE public.feature_flag_history;