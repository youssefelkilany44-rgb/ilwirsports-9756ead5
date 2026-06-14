CREATE OR REPLACE FUNCTION public.auto_grant_referral_memberships(_top_n int DEFAULT 3, _days int DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ref_tag text := 'referral-top-' || to_char(now(), 'YYYY-MM');
  _granted int := 0;
  _skipped int := 0;
  _rec record;
  _has_active boolean;
BEGIN
  FOR _rec IN
    SELECT user_id
    FROM public.get_top_card_referrers(_days::text || 'd', _top_n)
    WHERE user_id IS NOT NULL
    LIMIT _top_n
  LOOP
    SELECT EXISTS(
      SELECT 1 FROM public.memberships
      WHERE user_id = _rec.user_id
        AND status = 'active'
        AND tier IN ('plus','pro','elite')
        AND (period_end IS NULL OR period_end > now())
    ) INTO _has_active;

    IF _has_active THEN
      _skipped := _skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.memberships(user_id, tier, status, period_start, period_end, provider, provider_ref, cancel_at_period_end)
    VALUES (_rec.user_id, 'plus', 'active', now(), now() + interval '30 days', 'manual', _ref_tag, true)
    ON CONFLICT (user_id, tier) DO NOTHING;

    IF FOUND THEN _granted := _granted + 1; ELSE _skipped := _skipped + 1; END IF;
  END LOOP;

  INSERT INTO public.admin_audit_log(actor_id, action, target_type, target_id, metadata)
  VALUES (NULL, 'referral_membership_autogrant', 'memberships', NULL,
          jsonb_build_object('ref_tag', _ref_tag, 'granted', _granted, 'skipped', _skipped, 'top_n', _top_n, 'days', _days, 'at', now()));

  RETURN jsonb_build_object('granted', _granted, 'skipped', _skipped, 'ref_tag', _ref_tag);
END $$;

REVOKE ALL ON FUNCTION public.auto_grant_referral_memberships(int,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auto_grant_referral_memberships(int,int) TO service_role;

-- Schedule: first of every month at 02:00 UTC
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.unschedule('ilwir-referral-membership-autogrant')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ilwir-referral-membership-autogrant');

SELECT cron.schedule(
  'ilwir-referral-membership-autogrant',
  '0 2 1 * *',
  $$ SELECT public.auto_grant_referral_memberships(3, 30); $$
);