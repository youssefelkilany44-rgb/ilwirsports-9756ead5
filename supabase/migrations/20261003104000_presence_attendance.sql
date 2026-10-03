-- ============================================================================
-- 015 T050 — Proof-of-presence attendance (FR-G01..G04, FR-G06).
--
-- Forward-only, idempotent (re-runnable). Builds the geo/presence substrate for
-- attendance and hardens the legacy static-token paths. No PostGIS: distance is
-- a plain SQL haversine (`public.geo_distance_m`).
--
-- AUTHORITY MODEL IS UNCHANGED. `consume_attendance_challenge` keeps its live
-- (challenge_id, nonce, mode) contract, its host/co-host/admin + owner authority
-- split, its error codes and every existing return key (ok/changed/participant_id);
-- only new keys (decision/confidence/reasons) are ADDED, plus one optional trailing
-- `_scanner_geo jsonb DEFAULT NULL` argument. `mint_attendance_challenge`,
-- `get_session_qr_token` and `checkin_with_qr_self` keep their signatures.
--
-- PRIVACY: raw lat/lng enter the RPCs and are NEVER persisted. No new table has a
-- lat/lng (or latitude/longitude) column — proven in the PGlite harness via
-- pg_attribute on regclass, never information_schema by table_name.
--
-- SCORING (contracts/rpc-and-routes.md "Attendance"): token fresh +40, player inside
-- the session geofence +30, pair distance <= 100 m +20, accuracy <= 50 m +10,
-- anomaly -40. >= 80 accept, 50-79 review, < 50 reject. A denied/unavailable
-- location caps the score at 60 and can only ever reach `review`.
--
-- PAIR DISTANCE: presence stores only the player's distance to the venue (no
-- coordinates), so the player<->scanner distance is bounded by the sum of the two
-- venue distances. The upper bound is used deliberately — it is the conservative
-- (security-first) choice against a relayed screenshot.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Haversine distance, metres. R = 6371008.8 (mean Earth radius).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.geo_distance_m(
  lat1 float8, lng1 float8, lat2 float8, lng2 float8
)
RETURNS float8
LANGUAGE sql
IMMUTABLE
STRICT
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT 2 * 6371008.8 * asin(
    sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2)
      + cos(radians(lat1)) * cos(radians(lat2))
        * power(sin(radians(lng2 - lng1) / 2), 2)
    )
  )
$$;

REVOKE ALL ON FUNCTION public.geo_distance_m(float8, float8, float8, float8) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.geo_distance_m(float8, float8, float8, float8) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Tables.
-- ---------------------------------------------------------------------------

-- 2a. Presence pings. 24 h TTL (purged). NO coordinates: distance/accuracy only.
CREATE TABLE IF NOT EXISTS public.attendance_presence (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   uuid REFERENCES public.sessions(id) ON DELETE CASCADE,
  flex_match_id uuid,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_hash  text,
  distance_m   integer,
  accuracy_m   integer,
  pair_ref     text,
  platform     text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_presence_target_check
    CHECK (session_id IS NOT NULL OR flex_match_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS attendance_presence_lookup_idx
  ON public.attendance_presence(session_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS attendance_presence_ttl_idx
  ON public.attendance_presence(created_at);
CREATE INDEX IF NOT EXISTS attendance_presence_device_idx
  ON public.attendance_presence(device_hash) WHERE device_hash IS NOT NULL;

-- 2b. Proofs. At most one ACCEPTED proof per (session, user).
CREATE TABLE IF NOT EXISTS public.attendance_proofs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      uuid REFERENCES public.sessions(id) ON DELETE CASCADE,
  flex_match_id   uuid,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind            text NOT NULL
                    CHECK (kind IN ('host_scan_pass','self_rotating_code','flex_scan','manual_review','legacy_self_qr')),
  scanner_id      uuid,
  decision        text NOT NULL CHECK (decision IN ('accept','review','reject')),
  confidence      smallint NOT NULL CHECK (confidence BETWEEN 0 AND 100),
  distance_m      integer,
  accuracy_m      integer,
  pair_distance_m integer,
  geo_result      text CHECK (geo_result IN ('in','near','far','low_accuracy','denied','unavailable')),
  device_hash     text,
  reasons         text[] NOT NULL DEFAULT ARRAY[]::text[],
  signals         jsonb NOT NULL DEFAULT '{}'::jsonb,
  reviewed_by     uuid,
  reviewed_at     timestamptz,
  review_note     text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS attendance_proofs_accept_uniq
  ON public.attendance_proofs(session_id, user_id)
  WHERE decision = 'accept';
CREATE INDEX IF NOT EXISTS attendance_proofs_session_idx
  ON public.attendance_proofs(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS attendance_proofs_user_idx
  ON public.attendance_proofs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS attendance_proofs_review_idx
  ON public.attendance_proofs(decision) WHERE decision = 'review';

-- 2c. Anomalies (inline flags + the future sweep's findings).
CREATE TABLE IF NOT EXISTS public.attendance_anomalies (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          text NOT NULL,
  severity      smallint NOT NULL DEFAULT 1 CHECK (severity BETWEEN 0 AND 5),
  user_id       uuid,
  session_id    uuid,
  flex_match_id uuid,
  device_hash   text,
  details       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  resolved_by   uuid
);
CREATE INDEX IF NOT EXISTS attendance_anomalies_user_idx
  ON public.attendance_anomalies(user_id, session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS attendance_anomalies_open_idx
  ON public.attendance_anomalies(created_at DESC) WHERE resolved_at IS NULL;

-- 2d. Server-only secrets (never granted to clients).
CREATE TABLE IF NOT EXISTS public.session_checkin_secrets (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  secret     bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.flex_match_secrets (
  match_id   uuid PRIMARY KEY,
  secret     bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2e. Device binding (a soft signal: a client id can be reset).
CREATE TABLE IF NOT EXISTS public.user_devices (
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_hash text NOT NULL,
  platform    text,
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_hash)
);
CREATE INDEX IF NOT EXISTS user_devices_hash_idx ON public.user_devices(device_hash);

-- ---------------------------------------------------------------------------
-- 3. sessions.geofence_m (50..500 m).
-- ---------------------------------------------------------------------------
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS geofence_m integer NOT NULL DEFAULT 150
    CHECK (geofence_m BETWEEN 50 AND 500);

-- ---------------------------------------------------------------------------
-- 4. Device hash: hmac(client_device_id, pepper). A stable, non-reversible id
--    used only to spot one device across multiple accounts.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.attendance_device_hash(_device_id text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT encode(
    extensions.hmac(convert_to(_device_id, 'utf8'),
                    convert_to('ilwir-device-pepper-v1', 'utf8'),
                    'sha256'),
    'hex')
$$;

REVOKE ALL ON FUNCTION public.attendance_device_hash(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_device_hash(text) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Presence purge (24 h TTL). Called by the anomaly/purge cron in T053; also
--    safe to call directly.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_attendance_presence()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_n integer;
BEGIN
  DELETE FROM public.attendance_presence
   WHERE created_at < now() - interval '24 hours';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_attendance_presence() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_attendance_presence() TO service_role;

-- ---------------------------------------------------------------------------
-- 6. post_attendance_presence — records distance/accuracy only, never lat/lng.
--    Contract signature (contracts/rpc-and-routes.md). 12/min per user.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.post_attendance_presence(
  _session_id uuid,
  _flex_match_id uuid,
  _lat float8,
  _lng float8,
  _accuracy_m float8,
  _platform text,
  _device_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_sess    public.sessions%ROWTYPE;
  v_recent  integer;
  v_distance_m integer;
  v_accuracy_m integer;
  v_geo     text;
  v_hash    text;
  v_geofence integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF _session_id IS NULL AND _flex_match_id IS NULL THEN
    RAISE EXCEPTION 'invalid_target' USING ERRCODE = '22023';
  END IF;
  IF _lat IS NULL OR _lng IS NULL THEN
    RAISE EXCEPTION 'invalid_coordinates' USING ERRCODE = '22023';
  END IF;

  -- Rate limit: 12 pings / minute / user.
  SELECT count(*) INTO v_recent
    FROM public.attendance_presence
   WHERE user_id = v_actor
     AND created_at > now() - interval '1 minute';
  IF v_recent >= 12 THEN
    RAISE EXCEPTION 'presence_rate_limited' USING ERRCODE = '22023';
  END IF;

  v_accuracy_m := round(COALESCE(_accuracy_m, 0))::integer;

  IF _session_id IS NOT NULL THEN
    SELECT * INTO v_sess FROM public.sessions WHERE id = _session_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.session_participants
       WHERE session_id = _session_id AND user_id = v_actor
    ) THEN
      RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
    END IF;
    v_geofence := COALESCE(v_sess.geofence_m, 150);
    IF v_sess.lat IS NULL OR v_sess.lng IS NULL THEN
      v_geo := 'unavailable';
      v_distance_m := NULL;
    ELSE
      v_distance_m := round(public.geo_distance_m(_lat, _lng, v_sess.lat, v_sess.lng))::integer;
      IF v_accuracy_m > 150 THEN
        v_geo := 'low_accuracy';
      ELSIF (v_distance_m - LEAST(v_accuracy_m, 100)) <= v_geofence THEN
        v_geo := 'in';
      ELSIF v_distance_m <= 2 * v_geofence THEN
        v_geo := 'near';
      ELSE
        v_geo := 'far';
      END IF;
    END IF;
  ELSE
    v_geo := 'unavailable';
    v_distance_m := NULL;
  END IF;

  v_hash := public.attendance_device_hash(_device_id);

  INSERT INTO public.attendance_presence
    (session_id, flex_match_id, user_id, device_hash, distance_m, accuracy_m, platform)
  VALUES
    (_session_id, _flex_match_id, v_actor, v_hash, v_distance_m, v_accuracy_m, _platform);

  IF v_hash IS NOT NULL THEN
    INSERT INTO public.user_devices(user_id, device_hash, platform)
    VALUES (v_actor, v_hash, _platform)
    ON CONFLICT (user_id, device_hash)
    DO UPDATE SET last_seen = now(), platform = EXCLUDED.platform;
  END IF;

  RETURN jsonb_build_object('geo_result', v_geo, 'distance_m', v_distance_m);
END;
$$;

REVOKE ALL ON FUNCTION public.post_attendance_presence(uuid, uuid, float8, float8, float8, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_attendance_presence(uuid, uuid, float8, float8, float8, text, text)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. attendance_evaluate — shared scoring. Returns decision/confidence/reasons
--    and the geo signals. Internal (SECURITY DEFINER, not client-callable).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.attendance_evaluate(
  _session_id uuid,
  _user_id uuid,
  _scanner_geo jsonb DEFAULT NULL,
  _device_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sess       public.sessions%ROWTYPE;
  v_pres       public.attendance_presence%ROWTYPE;
  v_now        timestamptz := now();
  v_geofence   integer;
  v_score      integer := 0;
  v_reasons    text[] := ARRAY[]::text[];
  v_found      boolean := false;
  v_dist       integer;
  v_acc        integer;
  v_geo        text := 'denied';
  v_pair       integer;
  v_slat       float8;
  v_slng       float8;
  v_sdist      integer;
  v_signals    jsonb := '{}'::jsonb;
  v_anomaly    boolean := false;
  v_decision   text;
  v_confidence integer;
BEGIN
  SELECT * INTO v_sess FROM public.sessions WHERE id = _session_id;
  v_geofence := COALESCE(v_sess.geofence_m, 150);

  -- Latest presence ping from the pass owner within the 30 s freshness window.
  SELECT * INTO v_pres
    FROM public.attendance_presence
   WHERE session_id = _session_id
     AND user_id = _user_id
     AND created_at > v_now - interval '30 seconds'
   ORDER BY created_at DESC
   LIMIT 1;
  v_found := FOUND;

  -- Token is valid + unexpired at this point (the caller's hard gates passed).
  v_score := v_score + 40;
  v_reasons := array_append(v_reasons, 'token_fresh');

  IF v_found THEN
    v_dist := v_pres.distance_m;
    v_acc  := COALESCE(v_pres.accuracy_m, 0);
    IF v_dist IS NULL THEN
      v_geo := 'unavailable';
      v_reasons := array_append(v_reasons, 'player_location_unavailable');
    ELSIF v_acc > 150 THEN
      v_geo := 'low_accuracy';
      v_reasons := array_append(v_reasons, 'player_low_accuracy');
    ELSIF (v_dist - LEAST(v_acc, 100)) <= v_geofence THEN
      v_geo := 'in';
      v_score := v_score + 30;
      v_reasons := array_append(v_reasons, 'player_in_geofence');
    ELSIF v_dist <= 2 * v_geofence THEN
      v_geo := 'near';
      v_reasons := array_append(v_reasons, 'player_near');
    ELSE
      v_geo := 'far';
      v_reasons := array_append(v_reasons, 'player_far');
    END IF;

    IF v_acc <= 50 THEN
      v_score := v_score + 10;
      v_reasons := array_append(v_reasons, 'accuracy_ok');
    END IF;
  ELSE
    v_geo := 'denied';
    v_reasons := array_append(v_reasons, 'location_denied');
  END IF;

  -- Scanner geo (host/co-host device at scan time).
  IF _scanner_geo IS NOT NULL
     AND (_scanner_geo ? 'lat') AND (_scanner_geo ? 'lng')
     AND v_sess.lat IS NOT NULL AND v_sess.lng IS NOT NULL THEN
    v_slat := (_scanner_geo ->> 'lat')::float8;
    v_slng := (_scanner_geo ->> 'lng')::float8;
    IF v_slat IS NOT NULL AND v_slng IS NOT NULL THEN
      v_sdist := round(public.geo_distance_m(v_slat, v_slng, v_sess.lat, v_sess.lng))::integer;
      IF v_found AND v_dist IS NOT NULL THEN
        -- Conservative upper bound: both distances are measured from the venue.
        v_pair := v_dist + v_sdist;
      END IF;
    END IF;
  END IF;

  IF v_pair IS NOT NULL AND v_pair <= 100 THEN
    v_score := v_score + 20;
    v_reasons := array_append(v_reasons, 'pair_close');
  ELSIF v_pair IS NOT NULL THEN
    v_reasons := array_append(v_reasons, 'pair_far');
  END IF;

  -- Anomaly: same device hash on another account in this session (24 h).
  IF _device_hash IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.attendance_presence p
       WHERE p.session_id = _session_id
         AND p.device_hash = _device_hash
         AND p.user_id <> _user_id
         AND p.created_at > v_now - interval '24 hours'
    ) THEN
      v_anomaly := true;
      v_score := v_score - 40;
      v_reasons := array_append(v_reasons, 'shared_device');
      v_signals := v_signals || jsonb_build_object('anomaly', true, 'shared_device', true);
      INSERT INTO public.attendance_anomalies
        (kind, severity, user_id, session_id, device_hash, details)
      VALUES
        ('shared_device', 2, _user_id, _session_id, _device_hash,
         jsonb_build_object('reason', 'same device_hash on another account in this session'));
    END IF;
  END IF;

  v_score := GREATEST(0, LEAST(100, v_score));

  IF NOT v_found THEN
    -- Denied/unavailable location can only ever reach review.
    v_decision := 'review';
    v_confidence := LEAST(v_score, 60);
    v_reasons := array_append(v_reasons, 'location_cap_review');
  ELSIF v_dist IS NOT NULL AND (v_dist - LEAST(v_acc, 100)) > 2 * v_geofence THEN
    -- Clearly outside the geofence: a relayed screenshot with a distant phone.
    v_decision := 'reject';
    v_confidence := v_score;
    v_reasons := array_append(v_reasons, 'geo_far');
  ELSIF v_score >= 80 THEN
    v_decision := 'accept';
    v_confidence := v_score;
  ELSIF v_score >= 50 THEN
    v_decision := 'review';
    v_confidence := v_score;
  ELSE
    v_decision := 'reject';
    v_confidence := v_score;
  END IF;

  RETURN jsonb_build_object(
    'decision', v_decision,
    'confidence', v_confidence,
    'reasons', v_reasons,
    'distance_m', v_dist,
    'accuracy_m', v_acc,
    'pair_distance_m', v_pair,
    'geo_result', v_geo,
    'signals', v_signals,
    'anomaly', v_anomaly);
END;
$$;

REVOKE ALL ON FUNCTION public.attendance_evaluate(uuid, uuid, jsonb, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_evaluate(uuid, uuid, jsonb, text) TO service_role;

-- ---------------------------------------------------------------------------
-- 8. mint_attendance_challenge — live contract preserved (challenge_id, nonce,
--    expires_at); TTL 60 -> 30 s; rate limit 6 -> 10 / minute.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mint_attendance_challenge(_session_id uuid)
RETURNS TABLE(challenge_id uuid, nonce text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_part  public.session_participants%ROWTYPE;
  v_state text;
  v_start timestamptz;
  v_end   timestamptz;
  v_now   timestamptz := now();
  v_recent int;
  v_nonce  text;
  v_exp    timestamptz;
  v_row    public.attendance_qr_challenges%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT status::text, start_at,
         COALESCE(end_at, start_at + interval '6 hours')
    INTO v_state, v_start, v_end
    FROM public.sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_state = 'cancelled' THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;
  IF v_state = 'completed' OR v_state = 'ended' THEN
    RAISE EXCEPTION 'session_ended' USING ERRCODE = '22023';
  END IF;
  IF v_start IS NULL OR v_now < v_start - interval '30 minutes' OR v_now > v_end THEN
    RAISE EXCEPTION 'checkin_window_closed' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_part
    FROM public.session_participants
   WHERE session_id = _session_id AND user_id = v_actor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
  END IF;
  IF v_part.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Rate limit: max 10 challenges / minute / user / session (re-mint every 12 s).
  SELECT count(*) INTO v_recent
    FROM public.attendance_qr_challenges
   WHERE attendance_qr_challenges.session_id = _session_id
     AND attendance_qr_challenges.user_id = v_actor
     AND attendance_qr_challenges.created_at > v_now - interval '1 minute';
  IF v_recent >= 10 THEN
    RAISE EXCEPTION 'challenge_rate_limited' USING ERRCODE = '22023';
  END IF;

  v_nonce := encode(extensions.gen_random_bytes(32), 'hex');
  v_exp := v_now + interval '30 seconds';
  INSERT INTO public.attendance_qr_challenges
    (session_id, participant_id, user_id, nonce_hash, expires_at)
  VALUES (
    _session_id, v_part.id, v_actor,
    encode(extensions.digest(v_nonce, 'sha256'), 'hex'),
    v_exp
  )
  RETURNING * INTO v_row;
  DELETE FROM public.attendance_qr_challenges
   WHERE attendance_qr_challenges.expires_at < v_now - interval '1 hour';
  RETURN QUERY SELECT v_row.id, v_nonce, v_exp;
END;
$$;

REVOKE ALL ON FUNCTION public.mint_attendance_challenge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mint_attendance_challenge(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. consume_attendance_challenge — live authority preserved. The 3-arg live
--    signature is dropped and re-issued with a trailing optional `_scanner_geo`
--    so every existing 3-arg call site keeps resolving (default). Existing
--    return keys (ok/changed/participant_id) are preserved; decision/confidence/
--    reasons are added. Scoring is delegated to attendance_evaluate.
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.consume_attendance_challenge(uuid, text, text);

CREATE OR REPLACE FUNCTION public.consume_attendance_challenge(
  _challenge_id uuid,
  _nonce text,
  _mode text,
  _scanner_geo jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_ch    public.attendance_qr_challenges%ROWTYPE;
  v_sess  public.sessions%ROWTYPE;
  v_part  public.session_participants%ROWTYPE;
  v_now   timestamptz := now();
  v_is_host boolean := false;
  v_eval  jsonb;
  v_decision text;
  v_confidence integer;
  v_reasons text[];
  v_device_hash text;
  v_kind text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF _mode IS NULL THEN
    RAISE EXCEPTION 'invalid_mode_null' USING ERRCODE = '22023';
  END IF;
  IF _mode NOT IN ('host_scan', 'self') THEN
    RAISE EXCEPTION 'invalid_mode' USING ERRCODE = '22023';
  END IF;
  IF _nonce IS NULL OR length(_nonce) < 32 THEN
    RAISE EXCEPTION 'invalid_credential' USING ERRCODE = '22023';
  END IF;

  -- Lock the challenge first: concurrent consumes serialize here.
  SELECT * INTO v_ch
    FROM public.attendance_qr_challenges
   WHERE id = _challenge_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'challenge_not_found' USING ERRCODE = '22023';
  END IF;
  IF v_ch.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'challenge_replayed' USING ERRCODE = '22023';
  END IF;
  IF v_ch.expires_at < v_now THEN
    RAISE EXCEPTION 'challenge_expired' USING ERRCODE = '22023';
  END IF;
  IF v_ch.nonce_hash <> encode(extensions.digest(_nonce, 'sha256'), 'hex') THEN
    RAISE EXCEPTION 'invalid_credential' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sess FROM public.sessions WHERE id = v_ch.session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_sess.status = 'cancelled' THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;
  IF v_sess.status = 'completed' OR v_sess.status = 'ended'
     OR (v_sess.end_at IS NOT NULL AND v_now > v_sess.end_at) THEN
    RAISE EXCEPTION 'session_ended' USING ERRCODE = '22023';
  END IF;
  IF v_sess.start_at IS NOT NULL AND v_now < v_sess.start_at - interval '30 minutes' THEN
    RAISE EXCEPTION 'checkin_window_closed' USING ERRCODE = '22023';
  END IF;

  -- Authority by mode (unchanged).
  IF _mode = 'host_scan' THEN
    IF v_sess.host_id = v_actor OR public.has_role(v_actor, 'admin') THEN
      v_is_host := true;
    ELSIF EXISTS (
      SELECT 1 FROM public.session_co_hosts
       WHERE session_id = v_ch.session_id
         AND user_id = v_actor
         AND revoked_at IS NULL
    ) THEN
      v_is_host := true;
    END IF;
    IF NOT v_is_host THEN
      RAISE EXCEPTION 'not_host' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF v_ch.user_id <> v_actor THEN
      RAISE EXCEPTION 'not_owner' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO v_part
    FROM public.session_participants
   WHERE id = v_ch.participant_id AND session_id = v_ch.session_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = '42501';
  END IF;
  IF v_part.user_id <> v_ch.user_id THEN
    RAISE EXCEPTION 'binding_mismatch' USING ERRCODE = '22023';
  END IF;

  -- Unlock gate BEFORE the already-attended early return (P1-3 repair kept).
  IF NOT (SELECT public.is_session_unlocked(v_ch.session_id, v_part.user_id)) THEN
    RAISE EXCEPTION 'not_unlocked' USING ERRCODE = '22023';
  END IF;

  -- Mark consumed BEFORE stamping: even the already-attended path burns the
  -- credential so it can never be replayed against another row.
  UPDATE public.attendance_qr_challenges
     SET consumed_at = v_now WHERE id = v_ch.id;

  -- Idempotent: already verified stays verified, zero extra writes.
  IF v_part.status = 'attended' AND v_part.attended_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true, 'changed', false, 'participant_id', v_part.id,
      'decision', 'accept', 'confidence', 100,
      'reasons', jsonb_build_array('already_attended'));
  END IF;

  IF v_part.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Latest device hash for this user in the session (shared-device detection).
  SELECT device_hash INTO v_device_hash
    FROM public.attendance_presence
   WHERE session_id = v_ch.session_id AND user_id = v_ch.user_id
   ORDER BY created_at DESC
   LIMIT 1;

  v_eval := public.attendance_evaluate(v_ch.session_id, v_ch.user_id, _scanner_geo, v_device_hash);
  v_decision := v_eval ->> 'decision';
  v_confidence := (v_eval ->> 'confidence')::integer;
  v_reasons := ARRAY(SELECT jsonb_array_elements_text(v_eval -> 'reasons'));
  v_kind := CASE WHEN _mode = 'host_scan' THEN 'host_scan_pass' ELSE 'self_rotating_code' END;

  INSERT INTO public.attendance_proofs
    (session_id, user_id, kind, scanner_id, decision, confidence,
     distance_m, accuracy_m, pair_distance_m, geo_result, device_hash, reasons, signals)
  VALUES (
    v_ch.session_id, v_ch.user_id, v_kind, v_actor, v_decision, v_confidence,
    NULLIF(v_eval ->> 'distance_m', '')::integer,
    NULLIF(v_eval ->> 'accuracy_m', '')::integer,
    NULLIF(v_eval ->> 'pair_distance_m', '')::integer,
    v_eval ->> 'geo_result', v_device_hash, v_reasons,
    COALESCE(v_eval -> 'signals', '{}'::jsonb));

  IF v_decision = 'accept' THEN
    PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);
    UPDATE public.session_participants
       SET status = 'attended'::public.participant_status, attended_at = v_now
     WHERE id = v_part.id;
    PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

    INSERT INTO public.attendance_audit_log(
      session_id, participant_id, actor_id,
      action, previous_status, new_status, note, source
    ) VALUES (
      v_ch.session_id, v_part.id, v_actor,
      'qr_verified', v_part.status::text, 'attended',
      CASE WHEN _mode = 'host_scan' THEN 'host_camera_scan' ELSE 'self_qr' END,
      CASE WHEN _mode = 'host_scan' THEN 'qr_scan' ELSE 'self_qr' END
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'changed', (v_decision = 'accept'),
    'participant_id', v_part.id,
    'decision', v_decision,
    'confidence', v_confidence,
    'reasons', to_jsonb(v_reasons));
END;
$$;

REVOKE ALL ON FUNCTION public.consume_attendance_challenge(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_attendance_challenge(uuid, text, text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. get_session_checkin_code — host/co-host/admin only. 6-char code from an
--     HMAC over the current 15 s step; secret created on demand.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_session_checkin_code(_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_sess   public.sessions%ROWTYPE;
  v_secret bytea;
  v_step   bigint;
  v_mac    bytea;
  v_code   text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sess FROM public.sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (v_sess.host_id = v_actor
          OR public.has_role(v_actor, 'admin')
          OR EXISTS (
            SELECT 1 FROM public.session_co_hosts
             WHERE session_id = _session_id AND user_id = v_actor AND revoked_at IS NULL
          ))
  THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.session_checkin_secrets(session_id, secret)
  VALUES (_session_id, extensions.gen_random_bytes(32))
  ON CONFLICT (session_id) DO NOTHING;
  SELECT secret INTO v_secret FROM public.session_checkin_secrets WHERE session_id = _session_id;

  v_step := floor(extract(epoch FROM now()) / 15)::bigint;
  v_mac := extensions.hmac(
    convert_to(_session_id::text || ':' || v_step::text, 'utf8'),
    v_secret, 'sha256');
  v_code := upper(substr(encode(v_mac, 'hex'), 1, 6));

  RETURN jsonb_build_object(
    'code', v_code,
    'step_ends_at', to_timestamp((v_step + 1) * 15));
END;
$$;

REVOKE ALL ON FUNCTION public.get_session_checkin_code(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_session_checkin_code(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 11. checkin_with_rotating_code — player enters the host's 6-char code.
--     Accepts the current step (t) and the previous step (t-1); one proof per
--     user per session. Same scoring as consume.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.checkin_with_rotating_code(
  _session_id uuid,
  _code text,
  _geo jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_sess    public.sessions%ROWTYPE;
  v_part    public.session_participants%ROWTYPE;
  v_secret  bytea;
  v_step    bigint;
  v_code_t  text;
  v_code_p  text;
  v_eval    jsonb;
  v_decision text;
  v_confidence integer;
  v_reasons text[];
  v_device_hash text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sess FROM public.sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_sess.status = 'cancelled' THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_part
    FROM public.session_participants
   WHERE session_id = _session_id AND user_id = v_actor
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
  END IF;
  IF v_part.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Single consume per user per session (rotating-code path only).
  IF EXISTS (
    SELECT 1 FROM public.attendance_proofs
     WHERE session_id = _session_id AND user_id = v_actor
       AND kind = 'self_rotating_code'
       AND decision IN ('accept', 'review')
  ) THEN
    RETURN jsonb_build_object(
      'decision', 'review', 'confidence', 100,
      'reasons', jsonb_build_array('already_checked_in'));
  END IF;

  SELECT secret INTO v_secret FROM public.session_checkin_secrets WHERE session_id = _session_id;
  IF v_secret IS NULL THEN
    RETURN jsonb_build_object(
      'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('invalid_code'));
  END IF;

  v_step := floor(extract(epoch FROM now()) / 15)::bigint;
  v_code_t := upper(substr(encode(extensions.hmac(
    convert_to(_session_id::text || ':' || v_step::text, 'utf8'), v_secret, 'sha256'), 'hex'), 1, 6));
  v_code_p := upper(substr(encode(extensions.hmac(
    convert_to(_session_id::text || ':' || (v_step - 1)::text, 'utf8'), v_secret, 'sha256'), 'hex'), 1, 6));

  IF _code IS NULL OR (upper(_code) <> v_code_t AND upper(_code) <> v_code_p) THEN
    RETURN jsonb_build_object(
      'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('invalid_code'));
  END IF;

  SELECT device_hash INTO v_device_hash
    FROM public.attendance_presence
   WHERE session_id = _session_id AND user_id = v_actor
   ORDER BY created_at DESC
   LIMIT 1;

  v_eval := public.attendance_evaluate(_session_id, v_actor, _geo, v_device_hash);
  v_decision := v_eval ->> 'decision';
  v_confidence := (v_eval ->> 'confidence')::integer;
  v_reasons := ARRAY(SELECT jsonb_array_elements_text(v_eval -> 'reasons'));

  INSERT INTO public.attendance_proofs
    (session_id, user_id, kind, scanner_id, decision, confidence,
     distance_m, accuracy_m, pair_distance_m, geo_result, device_hash, reasons, signals)
  VALUES (
    _session_id, v_actor, 'self_rotating_code', v_actor, v_decision, v_confidence,
    NULLIF(v_eval ->> 'distance_m', '')::integer,
    NULLIF(v_eval ->> 'accuracy_m', '')::integer,
    NULLIF(v_eval ->> 'pair_distance_m', '')::integer,
    v_eval ->> 'geo_result', v_device_hash, v_reasons,
    COALESCE(v_eval -> 'signals', '{}'::jsonb));

  -- An ACCEPT is attendance. Stamp the participant through the same authorised
  -- boundary the host-scan path uses, so the existing XP trigger
  -- (xp_on_participant_change) keeps awarding session_attended off the ONE
  -- canonical attended_at stamp, and every roster/recap that reads
  -- session_participants agrees with the proof. review/reject never stamp.
  IF v_decision = 'accept' THEN
    PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);
    UPDATE public.session_participants
       SET status = 'attended'::public.participant_status, attended_at = now()
     WHERE id = v_part.id;
    PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

    INSERT INTO public.attendance_audit_log(
      session_id, participant_id, actor_id,
      action, previous_status, new_status, note, source
    ) VALUES (
      _session_id, v_part.id, v_actor,
      'qr_verified', v_part.status::text, 'attended',
      'rotating_code', 'self_qr'
    );
  END IF;

  RETURN jsonb_build_object(
    'decision', v_decision,
    'confidence', v_confidence,
    'reasons', to_jsonb(v_reasons),
    'changed', (v_decision = 'accept'));
END;
$$;

REVOKE ALL ON FUNCTION public.checkin_with_rotating_code(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkin_with_rotating_code(uuid, text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 12. resolve_attendance_review — host/co-host may confirm/deny a `review`
--     proof; anomaly-flagged proofs are admin-only. Accept is terminal.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_attendance_review(
  _proof_id uuid,
  _approve boolean,
  _note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_proof   public.attendance_proofs%ROWTYPE;
  v_is_admin boolean := false;
  v_is_host  boolean := false;
  v_anomaly  boolean := false;
  v_decision text;
  v_confidence integer;
  v_part     public.session_participants%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_proof FROM public.attendance_proofs WHERE id = _proof_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'proof_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_proof.decision <> 'review' THEN
    RAISE EXCEPTION 'not_reviewable' USING ERRCODE = '22023';
  END IF;

  v_is_admin := public.has_role(v_actor, 'admin');
  v_is_host := public.is_session_host(v_proof.session_id, v_actor)
               OR EXISTS (
                 SELECT 1 FROM public.session_co_hosts
                  WHERE session_id = v_proof.session_id
                    AND user_id = v_actor AND revoked_at IS NULL
               );
  IF NOT (v_is_host OR v_is_admin) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  v_anomaly := (v_proof.signals ? 'anomaly')
    OR EXISTS (
      SELECT 1 FROM public.attendance_anomalies
       WHERE user_id = v_proof.user_id
         AND session_id IS NOT DISTINCT FROM v_proof.session_id
         AND resolved_at IS NULL
    );
  IF v_anomaly AND NOT v_is_admin THEN
    RAISE EXCEPTION 'admin_review_required' USING ERRCODE = '42501';
  END IF;

  IF _approve THEN
    v_decision := 'accept';
    v_confidence := LEAST(100, v_proof.confidence + 25);
  ELSE
    v_decision := 'reject';
    v_confidence := v_proof.confidence;
  END IF;

  UPDATE public.attendance_proofs
     SET decision = v_decision,
         confidence = v_confidence,
         reviewed_by = v_actor,
         reviewed_at = now(),
         review_note = _note
   WHERE id = _proof_id;

  -- Confirming a review IS attendance (host-confirmed, so it earns the same
  -- QR-backed credit as an auto-accept). Stamp through the authorised boundary
  -- exactly as consume_attendance_challenge does. A deny never stamps. Only a
  -- participant who is still `joined` is flipped; an already-attended row is
  -- left alone (idempotent), and a session-less (Flex) proof has no row here.
  IF v_decision = 'accept' AND v_proof.session_id IS NOT NULL THEN
    SELECT * INTO v_part
      FROM public.session_participants
     WHERE session_id = v_proof.session_id AND user_id = v_proof.user_id
      FOR UPDATE;
    IF FOUND AND v_part.status = 'joined' THEN
      PERFORM set_config('ilwir.attendance_stamp_authorized', 'on', true);
      UPDATE public.session_participants
         SET status = 'attended'::public.participant_status, attended_at = now()
       WHERE id = v_part.id;
      PERFORM set_config('ilwir.attendance_stamp_authorized', 'off', true);

      INSERT INTO public.attendance_audit_log(
        session_id, participant_id, actor_id,
        action, previous_status, new_status, note, source
      ) VALUES (
        v_proof.session_id, v_part.id, v_actor,
        'qr_verified', 'joined', 'attended',
        COALESCE(NULLIF(_note, ''), 'review_confirmed'), 'host_reconcile'
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'proof_id', _proof_id,
    'decision', v_decision,
    'confidence', v_confidence);
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_attendance_review(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_attendance_review(uuid, boolean, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 13. Legacy lockdown A: get_session_qr_token is host/co-host/admin ONLY.
--     Participants (even unlocked ones) can no longer read the static token.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_session_qr_token(_session_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _t text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_session_host(_session_id, auth.uid())
     AND NOT public.has_role(auth.uid(), 'admin'::public.app_role)
     AND NOT EXISTS (
       SELECT 1 FROM public.session_co_hosts
        WHERE session_id = _session_id
          AND user_id = auth.uid()
          AND revoked_at IS NULL
     )
  THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT qr_token INTO _t FROM public.sessions WHERE id = _session_id;
  RETURN _t;
END $$;

REVOKE ALL ON FUNCTION public.get_session_qr_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_session_qr_token(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 14. Legacy lockdown B: checkin_with_qr_self can no longer ACCEPT. The static
--     token path is capped at `review` and writes an anomaly. Return keys are
--     preserved (ok/changed/previous_status/participant_id); decision/confidence/
--     reasons are added. No attended_at stamp is written.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.checkin_with_qr_self(
  _session_id uuid,
  _token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_session public.sessions%ROWTYPE;
  v_participant public.session_participants%ROWTYPE;
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_window_end timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_session
    FROM public.sessions
   WHERE id = _session_id
     AND qr_token = _token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_qr_token' USING ERRCODE = '22023';
  END IF;

  v_window_start := v_session.start_at - interval '30 minutes';
  v_window_end := COALESCE(v_session.end_at, v_session.start_at + interval '6 hours');
  IF v_now < v_window_start OR v_now > v_window_end THEN
    RAISE EXCEPTION 'checkin_window_closed' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_participant
    FROM public.session_participants
   WHERE session_id = _session_id
     AND user_id = v_actor
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
  END IF;

  IF v_participant.status = 'attended' THEN
    RETURN jsonb_build_object(
      'ok', true, 'changed', false, 'previous_status', v_participant.status,
      'participant_id', v_participant.id,
      'decision', 'review', 'confidence', 60,
      'reasons', jsonb_build_array('already_attended'));
  END IF;

  IF v_participant.status <> 'joined' THEN
    RAISE EXCEPTION 'invalid_status_transition' USING ERRCODE = '22023';
  END IF;

  -- Idempotent: a prior review from this legacy path is returned unchanged.
  IF EXISTS (
    SELECT 1 FROM public.attendance_proofs
     WHERE session_id = _session_id AND user_id = v_actor
       AND kind = 'legacy_self_qr' AND decision = 'review'
  ) THEN
    RETURN jsonb_build_object(
      'ok', true, 'changed', false, 'previous_status', v_participant.status,
      'participant_id', v_participant.id,
      'decision', 'review', 'confidence', 60,
      'reasons', jsonb_build_array('legacy_self_review_pending'));
  END IF;

  INSERT INTO public.attendance_proofs
    (session_id, user_id, kind, scanner_id, decision, confidence, reasons, signals)
  VALUES (
    _session_id, v_actor, 'legacy_self_qr', v_actor, 'review', 60,
    ARRAY['legacy_static_token', 'location_denied'],
    jsonb_build_object('anomaly', true, 'legacy_static_token', true));

  INSERT INTO public.attendance_anomalies
    (kind, severity, user_id, session_id, details)
  VALUES (
    'legacy_static_token', 2, v_actor, _session_id,
    jsonb_build_object('reason', 'static sessions.qr_token self-check-in is review-only after P0'));

  RETURN jsonb_build_object(
    'ok', true, 'changed', false, 'previous_status', v_participant.status,
    'participant_id', v_participant.id,
    'decision', 'review', 'confidence', 60,
    'reasons', jsonb_build_array('legacy_static_token', 'location_denied'));
END;
$$;

REVOKE ALL ON FUNCTION public.checkin_with_qr_self(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkin_with_qr_self(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 14b. is_session_co_host — definer helper so RLS policies never depend on a
--      client SELECT grant on session_co_hosts.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_session_co_host(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.session_co_hosts
     WHERE session_id = _session_id
       AND user_id = _user_id
       AND revoked_at IS NULL
  )
$$;

REVOKE ALL ON FUNCTION public.is_session_co_host(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_session_co_host(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 15. RLS + grants. No client INSERT anywhere; secrets tables carry no grants.
-- ---------------------------------------------------------------------------
ALTER TABLE public.attendance_presence       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_proofs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_anomalies      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_checkin_secrets   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flex_match_secrets        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_devices              ENABLE ROW LEVEL SECURITY;

-- attendance_presence: own rows (read only).
DROP POLICY IF EXISTS "attendance_presence read own" ON public.attendance_presence;
CREATE POLICY "attendance_presence read own" ON public.attendance_presence
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- attendance_proofs: own rows; hosts/co-hosts read their session's proofs.
DROP POLICY IF EXISTS "attendance_proofs read own" ON public.attendance_proofs;
CREATE POLICY "attendance_proofs read own" ON public.attendance_proofs
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "attendance_proofs read host" ON public.attendance_proofs;
CREATE POLICY "attendance_proofs read host" ON public.attendance_proofs
  FOR SELECT TO authenticated USING (
    public.is_session_host(session_id, auth.uid())
    OR public.is_session_co_host(session_id, auth.uid())
  );

-- attendance_anomalies: admins only.
DROP POLICY IF EXISTS "attendance_anomalies admin read" ON public.attendance_anomalies;
CREATE POLICY "attendance_anomalies admin read" ON public.attendance_anomalies
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- user_devices: own rows (read only).
DROP POLICY IF EXISTS "user_devices read own" ON public.user_devices;
CREATE POLICY "user_devices read own" ON public.user_devices
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- No INSERT/UPDATE/DELETE policies anywhere: clients cannot write these tables.
REVOKE INSERT, UPDATE, DELETE ON public.attendance_presence  FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.attendance_proofs    FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.attendance_anomalies FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_devices         FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.attendance_presence  TO authenticated;
GRANT SELECT ON public.attendance_proofs    TO authenticated;
GRANT SELECT ON public.user_devices         TO authenticated;
-- attendance_anomalies: no SELECT grant to anon; authenticated reads are RLS-gated.
GRANT SELECT ON public.attendance_anomalies TO authenticated;
GRANT ALL ON public.attendance_presence, public.attendance_proofs,
             public.attendance_anomalies, public.user_devices TO service_role;

-- Secrets tables: NO client access at all.
REVOKE ALL ON public.session_checkin_secrets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.flex_match_secrets      FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.session_checkin_secrets, public.flex_match_secrets TO service_role;

COMMIT;

-- ============================================================================
-- POST-APPLY VERIFICATION (each SHOULD raise the named code):
--   consume(_cid,_nonce,'host_scan') by a non-host   -> not_host
--   consume the same challenge twice                 -> challenge_replayed
--   consume a challenge with expires_at in the past  -> challenge_expired
--   get_session_checkin_code as a participant        -> not_authorized
--   get_session_qr_token as a participant            -> not_authorized
--   resolve_attendance_review on an accept proof     -> not_reviewable
--   resolve_attendance_review on an anomaly proof by the host -> admin_review_required
-- ============================================================================
