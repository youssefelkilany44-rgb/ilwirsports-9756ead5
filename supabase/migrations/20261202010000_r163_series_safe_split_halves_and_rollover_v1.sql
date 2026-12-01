-- R163: Series-Safe Split-Halves Occurrence Editing
-- Forward-only migration: removes the blanket SPLIT_HALVES_SERIES_PENDING block
-- inside public.update_session_split_halves so a host can configure or adjust
-- Split-Halves on an individual upcoming recurring occurrence before any non-host
-- player joins or pays, without mutating sibling occurrences in the series.
-- Preserves all security, sport, lineup, QR, and post-join lock invariants as well
-- as service_role-only execution ACLs.

BEGIN;

CREATE OR REPLACE FUNCTION public.update_session_split_halves(
  p_session_id uuid,
  p_halves_count smallint,
  p_segment_minutes_note smallint,
  p_tiers_cents jsonb
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $$
DECLARE
  v_session public.sessions%ROWTYPE;
  v_existing public.session_split_halves%ROWTYPE;
  v_sport text;
  v_has_history boolean;
  v_has_payments boolean;
  v_full integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_session FROM public.sessions
    WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.host_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'HOST_ONLY' USING ERRCODE='42501';
  END IF;
  IF v_session.status::text IN ('cancelled','ended','completed') OR
     v_session.start_at <= now() THEN
    RAISE EXCEPTION 'SPLIT_HALVES_SESSION_STARTED' USING ERRCODE='P0001';
  END IF;
  SELECT * INTO v_existing FROM public.session_split_halves
    WHERE session_id=p_session_id FOR UPDATE;
  SELECT EXISTS(
    SELECT 1 FROM public.session_participants
    WHERE session_id=p_session_id AND user_id <> v_session.host_id
  ) INTO v_has_history;
  SELECT EXISTS(
    SELECT 1 FROM public.participant_payments WHERE session_id=p_session_id
  ) INTO v_has_payments;

  IF p_halves_count IS NULL THEN
    IF v_existing.session_id IS NULL THEN RETURN false; END IF;
    IF v_has_history OR v_has_payments THEN
      RAISE EXCEPTION 'SPLIT_HALVES_LOCKED_AFTER_JOIN_OR_PAYMENT' USING ERRCODE='P0001';
    END IF;
    DELETE FROM public.session_split_halves_bookings
      WHERE session_id=p_session_id AND user_id=v_session.host_id;
    DELETE FROM public.session_split_halves WHERE session_id=p_session_id;
    RETURN false;
  END IF;

  SELECT lower(btrim(name)) INTO v_sport FROM public.sports
    WHERE id=v_session.sport_id;
  IF v_sport NOT IN ('football','futsal') OR v_sport IS NULL THEN
    RAISE EXCEPTION 'SPLIT_HALVES_SPORT_NOT_SUPPORTED' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(
    SELECT 1 FROM public.session_lineup_settings
    WHERE session_id=p_session_id AND enabled=true
  ) THEN
    RAISE EXCEPTION 'SPLIT_HALVES_LINEUP_REQUIRED' USING ERRCODE='P0001';
  END IF;
  -- R163: Recurring series occurrences are editable per-occurrence before any
  -- non-host player joins or pays (sibling occurrences remain untouched).
  IF NOT public.validate_split_halves_tiers(p_halves_count,p_tiers_cents) OR
     (p_segment_minutes_note IS NOT NULL AND
       p_segment_minutes_note NOT BETWEEN 1 AND 120) THEN
    RAISE EXCEPTION 'SPLIT_HALVES_INVALID_CONFIG' USING ERRCODE='22023';
  END IF;
  v_full := (p_tiers_cents->>p_halves_count::text)::integer;

  -- No retroactive repricing: package and full-session fee stay locked from
  -- the moment another player joins or any payment record exists.
  IF v_has_history OR v_has_payments THEN
    IF v_existing.session_id IS NULL OR
       v_existing.halves_count IS DISTINCT FROM p_halves_count OR
       v_existing.tiers_cents IS DISTINCT FROM p_tiers_cents THEN
      RAISE EXCEPTION 'SPLIT_HALVES_LOCKED_AFTER_JOIN_OR_PAYMENT' USING ERRCODE='P0001';
    END IF;
    UPDATE public.session_split_halves SET
      segment_minutes_note=p_segment_minutes_note
      WHERE session_id=p_session_id;
    RETURN true;
  END IF;

  IF NOT EXISTS(
    SELECT 1 FROM public.feature_flags
    WHERE key='split_halves_hosting' AND enabled=true
  ) THEN
    RAISE EXCEPTION 'SPLIT_HALVES_HOSTING_DISABLED' USING ERRCODE='P0001';
  END IF;
  IF v_full > 0 AND nullif(btrim(v_session.payment_qr_url),'') IS NULL THEN
    RAISE EXCEPTION 'DUITNOW_QR_REQUIRED' USING ERRCODE='P0001';
  END IF;

  INSERT INTO public.session_split_halves
    (session_id, halves_count, segment_minutes_note, tiers_cents)
    VALUES (p_session_id,p_halves_count,p_segment_minutes_note,p_tiers_cents)
    ON CONFLICT (session_id) DO UPDATE SET
      halves_count=excluded.halves_count,
      segment_minutes_note=excluded.segment_minutes_note,
      tiers_cents=excluded.tiers_cents;
  -- Existing host is the only possible booking; keep it full-match when
  -- enabling/adjusting a no-other-players session.
  INSERT INTO public.session_split_halves_bookings
    (session_id,user_id,halves_selected,amount_cents_snapshot)
    SELECT p_session_id,v_session.host_id,p_halves_count,v_full
      WHERE EXISTS(SELECT 1 FROM public.session_participants
                    WHERE session_id=p_session_id AND user_id=v_session.host_id)
    ON CONFLICT (session_id,user_id) DO UPDATE SET
      halves_selected=excluded.halves_selected,
      amount_cents_snapshot=excluded.amount_cents_snapshot;
  UPDATE public.sessions SET fee_cents=v_full,currency='MYR'
    WHERE id=p_session_id;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.update_session_split_halves(uuid,smallint,smallint,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_session_split_halves(uuid,smallint,smallint,jsonb)
  TO service_role;

COMMIT;
