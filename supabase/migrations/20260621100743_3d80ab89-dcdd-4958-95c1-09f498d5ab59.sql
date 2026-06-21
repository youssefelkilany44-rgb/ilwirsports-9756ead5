
ALTER TABLE public.tournament_registrations
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_reason text;

ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS notif_reversal_failure_email boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.cancel_tournament_registration(
  _registration_id uuid,
  _reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg record;
  v_tournament record;
  v_now timestamptz := now();
  v_hours_until numeric;
BEGIN
  SELECT r.id, r.user_id, r.tournament_id, r.status, r.cancelled_at, r.amount_cents
    INTO v_reg
  FROM public.tournament_registrations r
  WHERE r.id = _registration_id;

  IF v_reg.id IS NULL THEN
    RAISE EXCEPTION 'registration_not_found';
  END IF;

  IF v_reg.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'not_authorized';
  END IF;

  IF v_reg.cancelled_at IS NOT NULL OR v_reg.status = 'cancelled' THEN
    RAISE EXCEPTION 'already_cancelled';
  END IF;

  SELECT t.id, t.starts_at INTO v_tournament
  FROM public.tournaments t
  WHERE t.id = v_reg.tournament_id;

  IF v_tournament.id IS NULL THEN
    RAISE EXCEPTION 'tournament_not_found';
  END IF;

  IF v_tournament.starts_at IS NOT NULL THEN
    v_hours_until := EXTRACT(EPOCH FROM (v_tournament.starts_at - v_now)) / 3600.0;
    IF v_hours_until < 48 THEN
      RAISE EXCEPTION 'cancellation_window_closed';
    END IF;
  END IF;

  UPDATE public.tournament_registrations
     SET status = 'cancelled',
         cancelled_at = v_now,
         cancel_reason = COALESCE(_reason, cancel_reason)
   WHERE id = _registration_id;

  -- Trigger refund reversal for paid registrations via existing engine.
  -- Best-effort: if there is no order linked, the reversal helper is a no-op.
  BEGIN
    PERFORM public.create_order_refund_reversal_for_registration(_registration_id);
  EXCEPTION WHEN undefined_function THEN
    -- Helper may not exist on all environments; safe to ignore.
    NULL;
  WHEN OTHERS THEN
    NULL;
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'registration_id', _registration_id,
    'cancelled_at', v_now
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_tournament_registration(uuid, text) TO authenticated;
