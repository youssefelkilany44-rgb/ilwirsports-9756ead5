
CREATE OR REPLACE FUNCTION public.get_active_membership_tier(_user_id uuid)
RETURNS membership_tier
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT tier FROM public.memberships
  WHERE user_id = _user_id
    AND status IN ('active','cancelled')
    AND (period_end IS NULL OR period_end > now())
  ORDER BY CASE tier WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 ELSE 1 END DESC,
           period_end DESC NULLS LAST
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.cancel_membership_autorenew(_tier membership_tier)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  UPDATE public.memberships
     SET cancel_at_period_end = true,
         status = CASE WHEN status = 'active' THEN 'cancelled'::membership_status ELSE status END,
         updated_at = now()
   WHERE user_id = auth.uid() AND tier = _tier;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_revoke_membership(
  _user_id uuid, _tier membership_tier,
  _hard boolean DEFAULT false, _note text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF _hard THEN
    UPDATE public.memberships
       SET cancel_at_period_end = true,
           status = 'expired'::membership_status,
           period_end = LEAST(COALESCE(period_end, now()), now()),
           updated_at = now()
     WHERE user_id = _user_id AND tier = _tier;
  ELSE
    UPDATE public.memberships
       SET cancel_at_period_end = true,
           status = CASE WHEN status = 'active' THEN 'cancelled'::membership_status ELSE status END,
           updated_at = now()
     WHERE user_id = _user_id AND tier = _tier;
  END IF;

  BEGIN
    INSERT INTO public.membership_billing_events (provider, event_id, event_type, user_id, payload)
    VALUES ('manual'::membership_provider, 'admin_revoke:' || gen_random_uuid()::text,
            CASE WHEN _hard THEN 'admin_revoke_hard' ELSE 'admin_revoke_soft' END,
            _user_id,
            jsonb_build_object('by', auth.uid(), 'note', _note, 'tier', _tier::text));
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END;
$$;

DROP FUNCTION IF EXISTS public.admin_list_memberships(text, text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.admin_list_memberships(
  _tier text DEFAULT NULL::text,
  _status text DEFAULT NULL::text,
  _q text DEFAULT NULL::text,
  _limit integer DEFAULT 100,
  _offset integer DEFAULT 0
)
RETURNS TABLE(
  id uuid, user_id uuid, tier text, status text,
  effective_status text,
  period_start timestamptz, period_end timestamptz, provider text,
  cancel_at_period_end boolean, updated_at timestamptz,
  username text, display_name text, avatar_url text
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT m.id, m.user_id, m.tier::text, m.status::text,
         CASE
           WHEN m.status = 'expired' OR (m.period_end IS NOT NULL AND m.period_end <= now())
             THEN 'expired'
           WHEN m.status = 'past_due' THEN 'past_due'
           WHEN m.status = 'cancelled' OR m.cancel_at_period_end = true
             THEN 'cancelled'
           ELSE 'active'
         END AS effective_status,
         m.period_start, m.period_end, m.provider::text,
         m.cancel_at_period_end, m.updated_at,
         p.username, p.display_name, p.avatar_url
    FROM public.memberships m
    LEFT JOIN public.profiles p ON p.id = m.user_id
   WHERE public.has_role(auth.uid(), 'admin'::app_role)
     AND (_tier IS NULL OR m.tier::text = _tier)
     AND (
       _status IS NULL OR
       CASE
         WHEN m.status = 'expired' OR (m.period_end IS NOT NULL AND m.period_end <= now())
           THEN 'expired'
         WHEN m.status = 'past_due' THEN 'past_due'
         WHEN m.status = 'cancelled' OR m.cancel_at_period_end = true
           THEN 'cancelled'
         ELSE 'active'
       END = _status
     )
     AND (
       _q IS NULL OR _q = '' OR
       p.username ILIKE '%' || _q || '%' OR
       p.display_name ILIKE '%' || _q || '%'
     )
   ORDER BY m.updated_at DESC
   LIMIT GREATEST(_limit, 1)
   OFFSET GREATEST(_offset, 0);
$$;
