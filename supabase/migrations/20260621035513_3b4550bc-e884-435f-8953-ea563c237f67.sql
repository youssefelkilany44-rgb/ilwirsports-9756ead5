
-- 1. Seed kill-switch flags (idempotent)
INSERT INTO public.feature_flags (key, enabled, status, title, message, updated_at)
VALUES
  ('third_party_comps_visible', true, 'ok',
   'Community competitions visibility',
   'When OFF, community/club-organized competitions are hidden from all public browse paths. ILWIR-organized comps are always visible. Organizers still see their own comps in /me/organizing.',
   now()),
  ('third_party_comps_filter_mode', true, 'ok',
   'Community comps filter mode',
   'Reserved for future badge-only mode. v1 ignores this and treats the visibility flag as a hard hide.',
   now())
ON CONFLICT (key) DO NOTHING;

-- 2. Reversal linkage columns
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS refund_of_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS orders_refund_of_order_id_uniq
  ON public.orders(refund_of_order_id)
  WHERE refund_of_order_id IS NOT NULL;

ALTER TABLE public.tournament_registrations
  ADD COLUMN IF NOT EXISTS refund_of_registration_id uuid REFERENCES public.tournament_registrations(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS treg_refund_of_registration_id_uniq
  ON public.tournament_registrations(refund_of_registration_id)
  WHERE refund_of_registration_id IS NOT NULL;

-- 3. Reversal helpers (SECURITY DEFINER, idempotent)
CREATE OR REPLACE FUNCTION public.create_order_refund_reversal(_order_id uuid)
RETURNS TABLE (id uuid, was_created boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_orig public.orders%ROWTYPE;
  v_existing uuid;
  v_new_id uuid;
  v_org uuid;
BEGIN
  SELECT * INTO v_orig FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order % not found', _order_id;
  END IF;

  IF COALESCE(v_orig.commission_cents, 0) = 0
     AND COALESCE(v_orig.net_to_organizer_cents, 0) = 0 THEN
    -- Nothing to reverse (platform-organized or zero-commission order).
    RETURN QUERY SELECT NULL::uuid, false;
    RETURN;
  END IF;

  SELECT o.id INTO v_existing
  FROM public.orders o
  WHERE o.refund_of_order_id = _order_id
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN QUERY SELECT v_existing, false;
    RETURN;
  END IF;

  INSERT INTO public.orders (
    user_id, status, total_cents, currency, notes,
    organizer_user_id, commission_rate_bps_snapshot,
    commission_cents, net_to_organizer_cents,
    refund_of_order_id
  )
  VALUES (
    v_orig.user_id, 'refunded',
    -COALESCE(v_orig.total_cents, 0), v_orig.currency,
    'refund_reversal:' || _order_id::text,
    v_orig.organizer_user_id, v_orig.commission_rate_bps_snapshot,
    -COALESCE(v_orig.commission_cents, 0),
    -COALESCE(v_orig.net_to_organizer_cents, 0),
    _order_id
  )
  RETURNING orders.id INTO v_new_id;

  v_org := v_orig.organizer_user_id;
  IF v_org IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      v_org, 'payout.refund',
      'Entry refunded',
      'An entry was refunded. ' ||
        to_char((COALESCE(v_orig.net_to_organizer_cents,0)::numeric / 100), 'FM999990.00') ||
        ' will be deducted from your next payout.',
      jsonb_build_object(
        'order_id', _order_id,
        'reversal_order_id', v_new_id,
        'amount_cents_reversed', -COALESCE(v_orig.net_to_organizer_cents, 0)
      )
    );
  END IF;

  RETURN QUERY SELECT v_new_id, true;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_registration_refund_reversal(_reg_id uuid)
RETURNS TABLE (id uuid, was_created boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_orig public.tournament_registrations%ROWTYPE;
  v_existing uuid;
  v_new_id uuid;
  v_org uuid;
BEGIN
  SELECT * INTO v_orig FROM public.tournament_registrations WHERE id = _reg_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'registration % not found', _reg_id;
  END IF;

  IF COALESCE(v_orig.commission_cents, 0) = 0
     AND COALESCE(v_orig.net_to_organizer_cents, 0) = 0 THEN
    RETURN QUERY SELECT NULL::uuid, false;
    RETURN;
  END IF;

  SELECT r.id INTO v_existing
  FROM public.tournament_registrations r
  WHERE r.refund_of_registration_id = _reg_id
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN QUERY SELECT v_existing, false;
    RETURN;
  END IF;

  INSERT INTO public.tournament_registrations (
    tournament_id, user_id, status,
    fee_cents_snapshot, organizer_user_id, commission_rate_bps_snapshot,
    commission_cents, net_to_organizer_cents,
    refund_of_registration_id
  )
  VALUES (
    v_orig.tournament_id, v_orig.user_id, 'refunded',
    -COALESCE(v_orig.fee_cents_snapshot, 0),
    v_orig.organizer_user_id, v_orig.commission_rate_bps_snapshot,
    -COALESCE(v_orig.commission_cents, 0),
    -COALESCE(v_orig.net_to_organizer_cents, 0),
    _reg_id
  )
  RETURNING tournament_registrations.id INTO v_new_id;

  v_org := v_orig.organizer_user_id;
  IF v_org IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      v_org, 'payout.refund',
      'Tournament entry refunded',
      'A tournament entry was refunded. ' ||
        to_char((COALESCE(v_orig.net_to_organizer_cents,0)::numeric / 100), 'FM999990.00') ||
        ' will be deducted from your next payout.',
      jsonb_build_object(
        'registration_id', _reg_id,
        'reversal_registration_id', v_new_id,
        'amount_cents_reversed', -COALESCE(v_orig.net_to_organizer_cents, 0)
      )
    );
  END IF;

  RETURN QUERY SELECT v_new_id, true;
END;
$$;

REVOKE ALL ON FUNCTION public.create_order_refund_reversal(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_registration_refund_reversal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_order_refund_reversal(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_registration_refund_reversal(uuid) TO service_role;
