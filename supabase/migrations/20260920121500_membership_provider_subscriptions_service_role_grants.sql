-- Server-only retirement seam for the Issue #5 provider-subscription ledger.
-- Clients keep zero raw table privileges. The server may retire the exact
-- provider subscription only after HitPay confirms provider-side cancellation.
CREATE OR REPLACE FUNCTION public.retire_membership_provider_subscription(
  _user_id uuid,
  _recurring_id text,
  _note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row public.membership_provider_subscriptions%ROWTYPE;
BEGIN
  IF _user_id IS NULL OR NULLIF(btrim(_recurring_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_identity');
  END IF;

  UPDATE public.membership_provider_subscriptions
  SET status = 'cancelled',
      notes = CASE
        WHEN NULLIF(btrim(_note), '') IS NULL THEN notes
        WHEN notes IS NULL OR btrim(notes) = '' THEN _note
        ELSE notes || ' | ' || _note
      END
  WHERE user_id = _user_id
    AND recurring_billing_id = _recurring_id
    AND status = 'active'
  RETURNING * INTO _row;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'changed', true,
      'recurring_billing_id', _row.recurring_billing_id,
      'status', _row.status
    );
  END IF;

  SELECT * INTO _row
  FROM public.membership_provider_subscriptions
  WHERE user_id = _user_id
    AND recurring_billing_id = _recurring_id
  LIMIT 1;

  IF FOUND AND _row.status = 'cancelled' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'recurring_billing_id', _row.recurring_billing_id,
      'status', _row.status
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', false,
    'reason', CASE WHEN FOUND THEN 'not_active' ELSE 'not_found' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.retire_membership_provider_subscription(uuid,text,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retire_membership_provider_subscription(uuid,text,text)
  TO service_role;

NOTIFY pgrst, 'reload schema';
