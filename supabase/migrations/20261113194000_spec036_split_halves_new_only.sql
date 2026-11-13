-- Spec036 A102: new-session-only optional football/futsal Split-Halves.
-- FORWARD-ONLY / NOT PRODUCTION APPLIED. This never backfills an existing session.
-- Keep canonical create_session_with_host_participant(uuid etc), join_session(uuid),
-- and join_and_claim_lineup_spot unchanged. Each new RPC uses those same
-- authorization/capacity boundaries in ONE PostgreSQL transaction.
BEGIN;

CREATE OR REPLACE FUNCTION public.validate_split_halves_tiers(
  p_halves_count integer, p_tiers jsonb
) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE
SET search_path = 'pg_catalog'
AS $$
DECLARE v_key text; v_value jsonb; v_count integer := 0;
  v_free integer := 0; v_paid integer := 0;
BEGIN
  IF p_halves_count NOT BETWEEN 2 AND 4
     OR jsonb_typeof(p_tiers) IS DISTINCT FROM 'object'
     OR NOT p_tiers ? p_halves_count::text THEN
    RETURN false;
  END IF;
  FOR v_key, v_value IN SELECT key, value FROM jsonb_each(p_tiers) LOOP
    v_count := v_count + 1;
    IF v_key !~ '^[1-4]$' OR v_key::integer > p_halves_count
       OR jsonb_typeof(v_value) IS DISTINCT FROM 'number'
       OR v_value::text !~ '^[0-9]{1,6}$'
       OR v_value::text::integer > 100000 THEN
      RETURN false;
    END IF;
    IF v_value::text::integer = 0 THEN v_free := v_free + 1;
    ELSE v_paid := v_paid + 1; END IF;
  END LOOP;
  -- A free package in a paid session would be incorrectly classified by
  -- existing payment-eligibility checks. Until those paths support mixed
  -- free/paid packages, require all offered options to share the fee class.
  RETURN v_count BETWEEN 1 AND p_halves_count
    AND (v_free = 0 OR v_paid = 0);
EXCEPTION WHEN others THEN
  RETURN false;
END $$;

CREATE TABLE IF NOT EXISTS public.session_split_halves (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  halves_count smallint NOT NULL CHECK (halves_count BETWEEN 2 AND 4),
  segment_minutes_note smallint NULL CHECK (segment_minutes_note BETWEEN 1 AND 120),
  tiers_cents jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valid_split_halves_tiers
    CHECK (public.validate_split_halves_tiers(halves_count, tiers_cents))
);

CREATE TABLE IF NOT EXISTS public.session_split_halves_bookings (
  session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  halves_selected smallint NOT NULL CHECK (halves_selected BETWEEN 1 AND 4),
  amount_cents_snapshot integer NOT NULL CHECK (amount_cents_snapshot BETWEEN 0 AND 100000),
  selected_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, user_id),
  FOREIGN KEY (session_id,user_id)
    REFERENCES public.session_participants(session_id,user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_split_halves_bookings_user
  ON public.session_split_halves_bookings(user_id,session_id);

ALTER TABLE public.session_split_halves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_split_halves_bookings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_split_halves,public.session_split_halves_bookings FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.session_split_halves TO anon,authenticated;
GRANT SELECT ON public.session_split_halves_bookings TO authenticated;

CREATE POLICY split_halves_session_visibility ON public.session_split_halves
FOR SELECT TO anon,authenticated USING (
  EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_id
      AND ((s.visibility = 'public'::public.session_visibility
            AND s.status::text <> 'cancelled')
           OR (auth.uid() IS NOT NULL AND
               (s.host_id = auth.uid() OR public.can_view_session(s.id,auth.uid()))))
  )
);
CREATE POLICY split_halves_booking_owner_host ON public.session_split_halves_bookings
FOR SELECT TO authenticated USING (
  user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.sessions s
             WHERE s.id = session_id AND s.host_id = auth.uid())
  OR public.has_role(auth.uid(),'admin'::public.app_role)
);

-- Prevent the standard join RPC, lineup free-join RPC, or direct DML from
-- creating unpriced participants in opt-in sessions. The guarded split wrapper
-- is the only authorised join route, including left->joined reactivation.
CREATE OR REPLACE FUNCTION public.guard_split_halves_participant_selection()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $$
DECLARE v_found boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT
      (OLD.status::text = 'left' AND NEW.status::text IN ('joined','waitlist')) THEN
    RETURN NEW;
  END IF;
  IF NEW.status::text NOT IN ('joined','waitlist') THEN RETURN NEW; END IF;
  SELECT EXISTS(SELECT 1 FROM public.session_split_halves
                WHERE session_id = NEW.session_id) INTO v_found;
  IF NOT v_found THEN RETURN NEW; END IF;
  IF auth.uid() IS DISTINCT FROM NEW.user_id OR
      current_setting('ilwir.split_halves_join', true)
       IS DISTINCT FROM NEW.session_id::text || ':' || NEW.user_id::text THEN
    RAISE EXCEPTION 'SPLIT_HALVES_CHOICE_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER zz_guard_split_halves_participant_insert
BEFORE INSERT ON public.session_participants
FOR EACH ROW EXECUTE FUNCTION public.guard_split_halves_participant_selection();
CREATE TRIGGER zz_guard_split_halves_participant_rejoin
BEFORE UPDATE OF status ON public.session_participants
FOR EACH ROW EXECUTE FUNCTION public.guard_split_halves_participant_selection();

-- Set the expected amount once at submission; never trust a client amount.
-- The existing upload and pay-at-venue RPCs remain untouched.
CREATE OR REPLACE FUNCTION public.enforce_split_halves_payment_amount()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $$
DECLARE v_expected integer; v_has_mode boolean;
BEGIN
  SELECT EXISTS(SELECT 1 FROM public.session_split_halves
                WHERE session_id = NEW.session_id) INTO v_has_mode;
  IF NOT v_has_mode THEN RETURN NEW; END IF;
  SELECT amount_cents_snapshot INTO v_expected
    FROM public.session_split_halves_bookings
    WHERE session_id = NEW.session_id AND user_id = NEW.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SPLIT_HALVES_CHOICE_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.amount_cents IS NOT NULL
     AND OLD.amount_cents IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'SPLIT_HALVES_PAYMENT_SNAPSHOT_MISMATCH' USING ERRCODE = 'P0001';
  END IF;
  NEW.amount_cents := v_expected;
  RETURN NEW;
END $$;

CREATE TRIGGER a00_split_halves_payment_amount
BEFORE INSERT OR UPDATE ON public.participant_payments
FOR EACH ROW EXECUTE FUNCTION public.enforce_split_halves_payment_amount();

-- Atomic player package selection + canonical join. Other callers of the old
-- RPC are refused for opt-in sessions by the participant guard above.
CREATE OR REPLACE FUNCTION public.join_session_split_halves(
  p_session_id uuid, p_halves_selected smallint
) RETURNS public.participant_status
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $$
DECLARE v_uid uuid := auth.uid(); v_tiers jsonb; v_total smallint;
  v_expected integer; v_status public.participant_status;
  v_previous public.session_split_halves_bookings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
  -- Lock the session and settings BEFORE canonical join to serialize price,
  -- status, booking and capacity against concurrent edits and joins.
  SELECT c.tiers_cents,c.halves_count INTO v_tiers,v_total
    FROM public.sessions s JOIN public.session_split_halves c ON c.session_id=s.id
    WHERE s.id=p_session_id FOR UPDATE OF s,c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SPLIT_HALVES_NOT_ENABLED' USING ERRCODE='P0001';
  END IF;
  IF p_halves_selected IS NULL OR p_halves_selected < 1 OR
     p_halves_selected > v_total OR NOT v_tiers ? p_halves_selected::text THEN
    RAISE EXCEPTION 'SPLIT_HALVES_CHOICE_INVALID' USING ERRCODE='22023';
  END IF;
  v_expected := (v_tiers->>p_halves_selected::text)::integer;
  SELECT * INTO v_previous FROM public.session_split_halves_bookings
    WHERE session_id=p_session_id AND user_id=v_uid FOR UPDATE;
  IF FOUND AND (v_previous.halves_selected IS DISTINCT FROM p_halves_selected OR
                 v_previous.amount_cents_snapshot IS DISTINCT FROM v_expected) THEN
    RAISE EXCEPTION 'SPLIT_HALVES_CHOICE_LOCKED' USING ERRCODE='P0001';
  END IF;
  PERFORM set_config('ilwir.split_halves_join',
         p_session_id::text || ':' || v_uid::text, true);
  v_status := public.join_session(p_session_id);
  IF v_status::text NOT IN ('joined','attended','waitlist') THEN
    RAISE EXCEPTION 'SPLIT_HALVES_JOIN_FAILED' USING ERRCODE='P0001';
  END IF;
  INSERT INTO public.session_split_halves_bookings
    (session_id,user_id,halves_selected,amount_cents_snapshot)
    VALUES (p_session_id,v_uid,p_halves_selected,v_expected)
    ON CONFLICT (session_id,user_id) DO NOTHING;
  PERFORM set_config('ilwir.split_halves_join','',true);
  RETURN v_status;
END $$;

CREATE OR REPLACE FUNCTION public.join_and_claim_split_halves_spot(
  p_session_id uuid, p_team_index integer, p_slot_key text,
  p_halves_selected smallint
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $$
DECLARE v_uid uuid:=auth.uid(); v_status public.participant_status; v_spot jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
  v_status := public.join_session_split_halves(p_session_id,p_halves_selected);
  IF v_status::text NOT IN ('joined','attended') THEN
    RAISE EXCEPTION 'NO_FREE_SPOT' USING ERRCODE='P0001';
  END IF;
  v_spot := public._place_lineup_spot(p_session_id,v_uid,p_team_index,p_slot_key,NULL,false);
  RETURN jsonb_build_object('status',v_status,'spot',v_spot);
END $$;

-- New-session-only creation wrapper. It calls the exact canonical create
-- function and seats the host, then stores the config and host full selection
-- before the transaction commits. No part of an old session is updated.
CREATE OR REPLACE FUNCTION public.create_session_with_split_halves(
  p_data jsonb, p_halves_count smallint, p_segment_minutes_note smallint,
  p_tiers_cents jsonb
) RETURNS public.sessions
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $$
DECLARE v_row public.sessions; v_sport text; v_full integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
  SELECT lower(btrim(name)) INTO v_sport FROM public.sports
    WHERE id = (p_data->>'sport_id')::uuid;
  IF v_sport NOT IN ('football','futsal') OR v_sport IS NULL THEN
    RAISE EXCEPTION 'SPLIT_HALVES_SPORT_NOT_SUPPORTED' USING ERRCODE='22023';
  END IF;
  IF NOT public.validate_split_halves_tiers(p_halves_count,p_tiers_cents)
    OR (p_segment_minutes_note IS NOT NULL AND
        p_segment_minutes_note NOT BETWEEN 1 AND 120) THEN
    RAISE EXCEPTION 'SPLIT_HALVES_INVALID_CONFIG' USING ERRCODE='22023';
  END IF;
  -- Existing paid/free join and moderation checks currently use full fee.
  v_full := (p_tiers_cents->>p_halves_count::text)::integer;
  IF v_full > 0 AND NULLIF(btrim(p_data->>'payment_qr_url'),'') IS NULL THEN
    RAISE EXCEPTION 'DUITNOW_QR_REQUIRED' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.feature_flags
     WHERE key='split_halves_hosting' AND enabled=true
  ) THEN
    RAISE EXCEPTION 'SPLIT_HALVES_HOSTING_DISABLED' USING ERRCODE='P0001';
  END IF;
  IF (p_data->>'fee_cents')::integer IS DISTINCT FROM v_full OR
     upper(COALESCE(p_data->>'currency','MYR')) <> 'MYR' THEN
    RAISE EXCEPTION 'SPLIT_HALVES_PRICE_MISMATCH' USING ERRCODE='22023';
  END IF;
  -- The canonical function retains the existing auth, host capacity, venue,
  -- visibility, inclusion, payment QR and sport-settings business rules.
  v_row := public.create_session_with_host_participant(
    _title := p_data->>'title',
    _description := p_data->>'description',
    _sport_id := (p_data->>'sport_id')::uuid,
    _club_id := NULLIF(p_data->>'club_id','')::uuid,
    _start_at := (p_data->>'start_at')::timestamptz,
    _end_at := NULLIF(p_data->>'end_at','')::timestamptz,
    _venue_name := p_data->>'venue_name',
    _venue_address := p_data->>'venue_address',
    _venue_type := COALESCE(p_data->>'venue_type','outdoor'),
    _lat := NULLIF(p_data->>'lat','')::double precision,
    _lng := NULLIF(p_data->>'lng','')::double precision,
    _capacity := (p_data->>'capacity')::integer,
    _fee_cents := v_full,
    _currency := 'MYR',
    _visibility := COALESCE(p_data->>'visibility','public')::public.session_visibility,
    _access := COALESCE(p_data->>'access','open'),
    _min_skill := NULLIF(p_data->>'min_skill','')::public.skill_level,
    _recurrence_rule := NULLIF(p_data->>'recurrence_rule',''),
    _game_template := p_data->>'game_template',
    _min_games_per_team := NULLIF(p_data->>'min_games_per_team','')::integer,
    _include_host := COALESCE((p_data->>'include_host')::boolean,true),
    _gender := p_data->>'gender',
    _play_format := p_data->>'play_format',
    _photographer := COALESCE((p_data->>'photographer')::boolean,false),
    _payment_qr_url := p_data->>'payment_qr_url',
    _payment_qr_verified := COALESCE((p_data->>'payment_qr_verified')::boolean,false),
    _sport_settings := COALESCE(p_data->'sport_settings','{}'::jsonb)
  );
  INSERT INTO public.session_split_halves
    (session_id,halves_count,segment_minutes_note,tiers_cents)
    VALUES (v_row.id,p_halves_count,p_segment_minutes_note,p_tiers_cents);
  IF COALESCE((p_data->>'include_host')::boolean,true) THEN
    INSERT INTO public.session_split_halves_bookings
      (session_id,user_id,halves_selected,amount_cents_snapshot)
      VALUES (v_row.id,auth.uid(),p_halves_count,v_full);
  END IF;
  RETURN v_row;
END $$;

-- A limited badge feed; prices are private to the player and the session host.
CREATE OR REPLACE FUNCTION public.get_session_split_halves_badges(p_session_id uuid)
RETURNS TABLE(user_id uuid,halves_selected smallint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $$
  SELECT b.user_id,b.halves_selected
  FROM public.session_split_halves_bookings b JOIN public.sessions s
    ON s.id=b.session_id
  WHERE b.session_id=p_session_id
    -- Player identities on a public session are NOT public roster access.
    -- Never expose participant UUIDs to guests, strangers, or anonymous users.
    AND auth.uid() IS NOT NULL
    AND (
      s.host_id=auth.uid()
      OR public.has_role(auth.uid(),'admin'::public.app_role)
      OR EXISTS (
        SELECT 1 FROM public.session_participants p
         WHERE p.session_id=s.id AND p.user_id=auth.uid()
           AND p.status::text IN ('joined','attended')
      )
    );
$$;

REVOKE ALL ON FUNCTION public.create_session_with_split_halves(jsonb,smallint,smallint,jsonb),
  public.join_session_split_halves(uuid,smallint),
  public.join_and_claim_split_halves_spot(uuid,integer,text,smallint),
  public.get_session_split_halves_badges(uuid) FROM PUBLIC,anon,authenticated;
-- Direct client CREATE/JOIN access remains DENIED until the database can
-- independently check the server-attested static QR. The current browser
-- and server release flags are OFF. A raw RPC request must not bypass the
-- verification required by the safe host-create path.
GRANT EXECUTE ON FUNCTION public.get_session_split_halves_badges(uuid) TO authenticated;
-- Intentionally no anonymous grant for roster identity badges.
-- Host edit / retroactive conversion is safe ONLY before any non-host player
-- history or payment exists. Informational minutes may be changed later.
-- This mode controls price presentation, not match start/end duration.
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
  IF v_session.recurrence_rule IS NOT NULL THEN
    RAISE EXCEPTION 'SPLIT_HALVES_SERIES_PENDING' USING ERRCODE='P0001';
  END IF;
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
  FROM PUBLIC,anon,authenticated;
-- Direct EDIT access stays closed for the same QR-attestation reason.
-- Restore through an audited, authenticated server-only path after QA.

-- The public sessions.fee_cents remains the full-match sticker price;
-- participant_payments amounts remain immutable booking snapshots.
-- Legacy field and QR editors must not bypass the split configuration.
CREATE OR REPLACE FUNCTION public.guard_split_halves_session_payment_metadata()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $$
DECLARE v_full integer;
BEGIN
  SELECT (tiers_cents->>halves_count::text)::integer INTO v_full
    FROM public.session_split_halves WHERE session_id=NEW.id;
  IF FOUND THEN
    IF NEW.fee_cents IS DISTINCT FROM v_full THEN
      RAISE EXCEPTION 'SPLIT_HALVES_EDIT_PACKAGES_INSTEAD' USING ERRCODE='P0001';
    END IF;
    IF NEW.payment_qr_url IS DISTINCT FROM OLD.payment_qr_url THEN
      RAISE EXCEPTION 'SPLIT_HALVES_QR_LOCKED_UNTIL_DISABLED'
        USING ERRCODE='P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER z10_guard_split_halves_fee_qr
BEFORE UPDATE OF fee_cents,payment_qr_url ON public.sessions
FOR EACH ROW EXECUTE FUNCTION public.guard_split_halves_session_payment_metadata();

COMMIT;
