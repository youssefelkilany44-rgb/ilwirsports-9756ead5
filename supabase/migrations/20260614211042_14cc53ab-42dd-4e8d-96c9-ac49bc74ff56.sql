
ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.admin_list_memberships(
  _tier text DEFAULT NULL,
  _status text DEFAULT NULL,
  _q text DEFAULT NULL,
  _limit int DEFAULT 100,
  _offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  tier text,
  status text,
  period_start timestamptz,
  period_end timestamptz,
  provider text,
  cancel_at_period_end boolean,
  updated_at timestamptz,
  username text,
  display_name text,
  avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.id, m.user_id, m.tier::text, m.status::text,
         m.period_start, m.period_end, m.provider::text,
         m.cancel_at_period_end, m.updated_at,
         p.username, p.display_name, p.avatar_url
    FROM public.memberships m
    LEFT JOIN public.profiles p ON p.id = m.user_id
   WHERE public.has_role(auth.uid(), 'admin'::app_role)
     AND (_tier IS NULL OR m.tier::text = _tier)
     AND (_status IS NULL OR m.status::text = _status)
     AND (
       _q IS NULL OR _q = '' OR
       p.username ILIKE '%' || _q || '%' OR
       p.display_name ILIKE '%' || _q || '%'
     )
   ORDER BY m.updated_at DESC
   LIMIT GREATEST(_limit, 1)
   OFFSET GREATEST(_offset, 0);
$$;
GRANT EXECUTE ON FUNCTION public.admin_list_memberships(text,text,text,int,int) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_grant_membership(
  _user_id uuid,
  _tier membership_tier,
  _cycle text DEFAULT 'monthly',
  _note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  v_event_id := 'admin_grant:' || gen_random_uuid()::text;
  PERFORM public.apply_membership_event(
    v_event_id,
    'admin_grant',
    _user_id,
    _tier,
    _cycle,
    'active'::membership_status,
    'manual'::membership_provider,
    v_event_id,
    jsonb_build_object('granted_by', auth.uid(), 'note', _note)
  );
  RETURN _user_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_grant_membership(uuid, membership_tier, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_revoke_membership(
  _user_id uuid,
  _tier membership_tier,
  _hard boolean DEFAULT false,
  _note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  UPDATE public.memberships
     SET cancel_at_period_end = true,
         status = CASE WHEN _hard THEN 'cancelled'::membership_status ELSE status END,
         updated_at = now()
   WHERE user_id = _user_id AND tier = _tier;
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
GRANT EXECUTE ON FUNCTION public.admin_revoke_membership(uuid, membership_tier, boolean, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_membership_autorenew(_tier membership_tier)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  UPDATE public.memberships
     SET cancel_at_period_end = true,
         updated_at = now()
   WHERE user_id = auth.uid() AND tier = _tier;
END;
$$;
GRANT EXECUTE ON FUNCTION public.cancel_membership_autorenew(membership_tier) TO authenticated;

CREATE OR REPLACE FUNCTION public.my_billing_history(_limit int DEFAULT 50)
RETURNS TABLE (
  id uuid,
  source text,
  tier text,
  cycle text,
  amount_cents int,
  currency text,
  status text,
  provider text,
  reference text,
  occurred_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.id, 'intent'::text AS source, i.tier::text, i.cycle,
         i.amount_cents, i.currency, i.status, i.provider::text,
         i.provider_ref, i.created_at
    FROM public.membership_billing_intents i
   WHERE i.user_id = auth.uid()
   ORDER BY i.created_at DESC
   LIMIT GREATEST(_limit, 1);
$$;
GRANT EXECUTE ON FUNCTION public.my_billing_history(int) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_membership_kpis()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN public.has_role(auth.uid(), 'admin'::app_role) THEN
    jsonb_build_object(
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
    )
  ELSE jsonb_build_object('error','forbidden') END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_membership_kpis() TO authenticated;
