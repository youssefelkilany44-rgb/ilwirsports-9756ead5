-- 1) REVOKE from PUBLIC + explicit GRANTs (idempotent)
REVOKE EXECUTE ON FUNCTION public.admin_grant_membership(uuid, membership_tier, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_revoke_membership(uuid, membership_tier, boolean, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_list_memberships(text, text, text, integer, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_membership_kpis() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cancel_membership_autorenew(membership_tier) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.my_billing_history(integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.admin_grant_membership(uuid, membership_tier, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_revoke_membership(uuid, membership_tier, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_memberships(text, text, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_membership_kpis() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_membership_autorenew(membership_tier) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_billing_history(integer) TO authenticated, service_role;

-- 2) admin_membership_kpis → raise Forbidden for non-admins
CREATE OR REPLACE FUNCTION public.admin_membership_kpis()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  RETURN jsonb_build_object(
    'active_plus',   (SELECT count(*) FROM public.memberships WHERE status='active' AND tier='plus'),
    'active_pro',    (SELECT count(*) FROM public.memberships WHERE status='active' AND tier='pro'),
    'active_elite',  (SELECT count(*) FROM public.memberships WHERE status='active' AND tier='elite'),
    'past_due',      (SELECT count(*) FROM public.memberships WHERE status='past_due'),
    'cancelled_30d', (SELECT count(*) FROM public.memberships WHERE status='cancelled' AND updated_at > now() - interval '30 days'),
    'pending_intents', (SELECT count(*) FROM public.membership_billing_intents WHERE status='pending' AND provider='manual'::membership_provider),
    'mrr_cents', COALESCE((
      SELECT sum(t.price_monthly_cents)
      FROM public.memberships m
      JOIN public.membership_tiers t ON t.tier = m.tier
      WHERE m.status='active'
    ), 0)
  );
END;
$function$;

-- 3) auto_grant_referral_memberships → belt-and-braces internal guard
CREATE OR REPLACE FUNCTION public.auto_grant_referral_memberships(_top_n integer DEFAULT 3, _days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _ref_tag text := 'referral-top-' || to_char(now(), 'YYYY-MM');
  _granted int := 0;
  _skipped int := 0;
  _rec record;
  _has_active boolean;
BEGIN
  IF current_user NOT IN ('service_role','postgres','supabase_admin')
     AND NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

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
END
$function$;

-- Keep auto_grant restricted: revoke from public/authenticated, allow only service_role
REVOKE EXECUTE ON FUNCTION public.auto_grant_referral_memberships(integer, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.auto_grant_referral_memberships(integer, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.auto_grant_referral_memberships(integer, integer) TO service_role;