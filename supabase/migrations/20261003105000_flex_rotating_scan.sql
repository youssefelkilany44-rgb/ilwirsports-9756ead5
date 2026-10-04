-- ============================================================================
-- 015 T070 — Flex rotating scan v2 (FR-G07).
-- ============================================================================
-- STATUS: AUTHORED, NOT APPLIED. Production application is owner-gated.
--
-- Replaces the static-UUID QR ceremony with 6-char rotating codes (HMAC over
-- 15 s steps, t/t-1 accepted) while keeping every v1 safety property:
--   * scan timestamps still written ONLY by record_flex_scan (SECURITY
--     DEFINER) or service_role; the column REVOKE from 20260925120000 stays.
--   * issuer (side B) still cannot self-scan — 42501.
--   * accepted -> attended still requires both scan timestamps (trigger).
--   * one consume per (match, step, side): a screenshot replayed inside its
--     15 s window is rejected, not double-counted.
--   * rate limit (10 attempts/min per match+actor) now lives in SQL, next to
--     the state it protects; the app-level audit-threshold check is retired.
--   * pair distance decides accept vs review: scanner geo vs the issuer geo
--     the issuer's own device reported. Denied/stale/absent geo is review,
--     never accept. Proof rows use kind 'flex_scan' (already in the CHECK).
--
-- The old record_flex_scan(uuid, uuid) signature is kept as a wrapper that
-- raises FLEX_CODE_UPGRADE_REQUIRED so old clients fail loudly with an
-- upgrade message instead of a permission error.
--
-- RELEASE GATE (SQL-06): APPLY TOGETHER WITH THE T070 CODE PUBLISH. Old app
-- code calls the (uuid, uuid) signature and will receive
-- FLEX_CODE_UPGRADE_REQUIRED after this migration; new code calls the
-- (uuid, text, jsonb) signature. Ship both in the same window.
--
-- Depends on (all earlier by timestamp, all assumed applied):
--   20260925120000 (record_flex_scan v1, column REVOKE, guard triggers),
--   20261003104000 (geo_distance_m, attendance_proofs incl. flex_scan kind,
--   flex_match_secrets, grants).
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- --------------------------------------------------------------------------
-- 1) Scan attempts (rate-limit ledger, RPC-written only).
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.flex_scan_attempts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id     uuid NOT NULL,
  actor        uuid NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flex_scan_attempts_match_actor_idx
  ON public.flex_scan_attempts (match_id, actor, attempted_at DESC);

ALTER TABLE public.flex_scan_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flex_scan_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.flex_scan_attempts TO service_role;

-- --------------------------------------------------------------------------
-- 2) Single-consume ledger: one consume per (match, step, side).
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.flex_scan_consumptions (
  match_id    uuid NOT NULL,
  step        bigint NOT NULL,
  side        text NOT NULL CHECK (side IN ('a', 'b')),
  consumed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT flex_scan_consumptions_key UNIQUE (match_id, step, side)
);
CREATE INDEX IF NOT EXISTS flex_scan_consumptions_match_idx
  ON public.flex_scan_consumptions (match_id, consumed_at DESC);

ALTER TABLE public.flex_scan_consumptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flex_scan_consumptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.flex_scan_consumptions TO service_role;

-- --------------------------------------------------------------------------
-- 3) Issuer position on the existing secrets row (reported by side B).
-- --------------------------------------------------------------------------
ALTER TABLE public.flex_match_secrets
  ADD COLUMN IF NOT EXISTS issuer_lat double precision,
  ADD COLUMN IF NOT EXISTS issuer_lng double precision,
  ADD COLUMN IF NOT EXISTS issuer_geo_at timestamptz;

-- --------------------------------------------------------------------------
-- 4) get_flex_scan_code — issuer (side B) reads the current 6-char code.
--    Secret created on demand. Side A / outsiders are refused: the code is
--    only ever displayed on the issuer's device.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_flex_scan_code(_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_is_b   boolean := false;
  v_secret bytea;
  v_step   bigint;
  v_mac    bytea;
  v_code   text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.flex_players p
    JOIN public.flex_matches m ON m.id = _match_id
   WHERE p.user_id = v_actor
     AND p.id IN (m.side_b_player_id, m.partner_b_id)
  ) INTO v_is_b;
  IF NOT v_is_b THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.flex_match_secrets(match_id, secret)
  VALUES (_match_id, extensions.gen_random_bytes(32))
  ON CONFLICT (match_id) DO NOTHING;
  SELECT secret INTO v_secret FROM public.flex_match_secrets WHERE match_id = _match_id;

  v_step := floor(extract(epoch FROM now()) / 15)::bigint;
  v_mac := extensions.hmac(
    convert_to(_match_id::text || ':' || v_step::text, 'utf8'),
    v_secret, 'sha256');
  v_code := upper(substr(encode(v_mac, 'hex'), 1, 6));

  RETURN jsonb_build_object(
    'code', v_code,
    'step_ends_at', to_timestamp((v_step + 1) * 15));
END;
$$;

REVOKE ALL ON FUNCTION public.get_flex_scan_code(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_flex_scan_code(uuid) TO authenticated;

-- --------------------------------------------------------------------------
-- 5) report_flex_scan_geo — issuer (side B) reports its position. Best
--    effort: the scanner-side ceremony treats absent/stale geo as review.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_flex_scan_geo(
  _match_id uuid,
  _lat float8,
  _lng float8
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_b  boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF _lat IS NULL OR _lng IS NULL
     OR _lat < -90 OR _lat > 90 OR _lng < -180 OR _lng > 180 THEN
    RAISE EXCEPTION 'invalid_geo' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.flex_players p
    JOIN public.flex_matches m ON m.id = _match_id
   WHERE p.user_id = v_actor
     AND p.id IN (m.side_b_player_id, m.partner_b_id)
  ) INTO v_is_b;
  IF NOT v_is_b THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.flex_match_secrets(match_id, secret)
  VALUES (_match_id, extensions.gen_random_bytes(32))
  ON CONFLICT (match_id) DO NOTHING;
  UPDATE public.flex_match_secrets
     SET issuer_lat = _lat, issuer_lng = _lng, issuer_geo_at = now()
   WHERE match_id = _match_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.report_flex_scan_geo(uuid, float8, float8) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_flex_scan_geo(uuid, float8, float8) TO authenticated;

-- --------------------------------------------------------------------------
-- 6) record_flex_scan v2 — rotating-code ceremony.
--    (_match_id uuid, _code text, _geo jsonb DEFAULT NULL)
--    _geo: {"lat": float, "lng": float, "accuracy": float?, "denied": bool?}
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_flex_scan(
  _match_id uuid,
  _code text,
  _geo jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_match   public.flex_matches%ROWTYPE;
  v_side    text := NULL;
  v_secret  bytea;
  v_step    bigint;
  v_code_t  text;
  v_code_p  text;
  v_matched bigint;
  v_attempts integer;
  v_slat    float8 := NULL;
  v_slng    float8 := NULL;
  v_sacc    float8 := NULL;
  v_sdenied boolean := false;
  v_ilat    float8;
  v_ilng    float8;
  v_igeo_at timestamptz;
  v_pair_m  float8 := NULL;
  v_geo     text := 'unavailable';
  v_dec     text;
  v_conf    integer;
  v_reasons text[] := ARRAY[]::text[];
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'flex_scan_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- Serialize with rotation and other scans, same as v1.
  SELECT * INTO v_match FROM public.flex_matches WHERE id = _match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'match_not_found' USING ERRCODE = 'P0001';
  END IF;
  IF v_match.status <> 'accepted'
     AND NOT (v_match.status = 'attended' AND v_match.side_a_scanned_at IS NOT NULL) THEN
    RAISE EXCEPTION 'match_not_ready' USING ERRCODE = '42501';
  END IF;

  -- Idempotent replay: an already-proven match reports success without
  -- consuming (or needing) a code.
  IF v_match.status = 'attended' AND v_match.side_a_scanned_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'side', 'a',
      'already_scanned', true,
      'side_a_scanned_at', v_match.side_a_scanned_at,
      'side_b_scanned_at', v_match.side_b_scanned_at,
      'both_scanned', true,
      'status', v_match.status,
      'decision', 'accept');
  END IF;

  -- Rate limit lives here now: 10 attempts/min per (match, actor), counting
  -- failures too so codes cannot be brute-forced one step at a time.
  SELECT count(*) INTO v_attempts FROM public.flex_scan_attempts
   WHERE match_id = _match_id AND actor = v_actor
     AND attempted_at > now() - interval '1 minute';
  IF v_attempts >= 10 THEN
    -- Raised (not returned): limiting further attempts is the point, and a
    -- row inserted here would roll back with the raise anyway.
    RAISE EXCEPTION 'flex_scan_rate_limited' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.flex_scan_attempts(match_id, actor) VALUES (_match_id, v_actor);

  -- Side resolution includes doubles partners; owners win ties (v1 shape).
  SELECT CASE
           WHEN p.id = v_match.side_a_player_id OR p.id = v_match.partner_a_id THEN 'a'
           WHEN p.id = v_match.side_b_player_id OR p.id = v_match.partner_b_id THEN 'b'
         END
    INTO v_side
    FROM public.flex_players p
   WHERE p.user_id = v_actor
     AND p.id IN (v_match.side_a_player_id, v_match.side_b_player_id,
                  v_match.partner_a_id, v_match.partner_b_id)
   ORDER BY CASE WHEN p.id IN (v_match.side_a_player_id, v_match.side_b_player_id)
                 THEN 0 ELSE 1 END
   LIMIT 1;

  IF v_side IS NULL THEN
    RAISE EXCEPTION 'not_participant' USING ERRCODE = '42501';
  END IF;

  -- STD-02 (unchanged): the issuer can never verify itself.
  IF v_side = 'b' THEN
    RAISE EXCEPTION 'issuer_cannot_self_scan' USING ERRCODE = '42501';
  END IF;

  SELECT secret INTO v_secret FROM public.flex_match_secrets WHERE match_id = _match_id;
  IF v_secret IS NULL THEN
    -- Returned, not raised: the attempt row above must survive so failures
    -- count toward the SQL rate limit (a RAISE would roll it back).
    RETURN jsonb_build_object(
      'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('invalid_code'));
  END IF;

  v_step := floor(extract(epoch FROM now()) / 15)::bigint;
  v_code_t := upper(substr(encode(extensions.hmac(
    convert_to(_match_id::text || ':' || v_step::text, 'utf8'), v_secret, 'sha256'), 'hex'), 1, 6));
  v_code_p := upper(substr(encode(extensions.hmac(
    convert_to(_match_id::text || ':' || (v_step - 1)::text, 'utf8'), v_secret, 'sha256'), 'hex'), 1, 6));

  IF _code IS NULL OR (upper(_code) <> v_code_t AND upper(_code) <> v_code_p) THEN
    RETURN jsonb_build_object(
      'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('invalid_code'));
  END IF;
  v_matched := CASE WHEN upper(_code) = v_code_t THEN v_step ELSE v_step - 1 END;

  -- One consume per (match, step, side): a screenshot replayed inside its
  -- 15 s window is rejected, not double-counted. Returned, not raised, so
  -- the attempt row survives (see above).
  INSERT INTO public.flex_scan_consumptions(match_id, step, side)
  VALUES (_match_id, v_matched, v_side)
  ON CONFLICT (match_id, step, side) DO NOTHING;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'decision', 'reject', 'confidence', 0,
      'reasons', jsonb_build_array('flex_scan_already_consumed'));
  END IF;

  -- Scanner position: absent/denied/invalid geo is review, never accept.
  v_sdenied := COALESCE((_geo ->> 'denied') = 'true', false);
  IF (_geo ->> 'lat') ~ '^-?[0-9]+(\.[0-9]+)?$'
     AND (_geo ->> 'lng') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    v_slat := (_geo ->> 'lat')::float8;
    v_slng := (_geo ->> 'lng')::float8;
    IF v_slat < -90 OR v_slat > 90 OR v_slng < -180 OR v_slng > 180 THEN
      v_slat := NULL; v_slng := NULL;
    END IF;
  END IF;
  IF (_geo ->> 'accuracy') ~ '^[0-9]+(\.[0-9]+)?$' THEN
    v_sacc := (_geo ->> 'accuracy')::float8;
  END IF;

  SELECT issuer_lat, issuer_lng, issuer_geo_at
    INTO v_ilat, v_ilng, v_igeo_at
    FROM public.flex_match_secrets WHERE match_id = _match_id;

  IF v_sdenied OR v_slat IS NULL OR v_slng IS NULL THEN
    v_dec := 'review'; v_conf := 40; v_geo := 'denied';
    v_reasons := array_append(v_reasons, 'scanner_geo_unavailable');
  ELSIF v_sacc IS NOT NULL AND v_sacc > 100 THEN
    v_dec := 'review'; v_conf := 40; v_geo := 'low_accuracy';
    v_reasons := array_append(v_reasons, 'low_accuracy');
  ELSIF v_ilat IS NULL OR v_ilng IS NULL
        OR v_igeo_at IS NULL OR v_igeo_at < now() - interval '10 minutes' THEN
    v_dec := 'review'; v_conf := 40; v_geo := 'unavailable';
    v_reasons := array_append(v_reasons, 'issuer_geo_unavailable');
  ELSE
    v_pair_m := round(public.geo_distance_m(v_slat, v_slng, v_ilat, v_ilng));
    IF v_pair_m <= 150 THEN
      v_dec := 'accept';
      v_conf := CASE WHEN v_pair_m <= 25 THEN 95 ELSE 85 END;
      v_geo := CASE WHEN v_pair_m <= 25 THEN 'in' ELSE 'near' END;
      v_reasons := array_append(v_reasons, 'pair_proximity');
    ELSE
      v_dec := 'review'; v_conf := 40; v_geo := 'far';
      v_reasons := array_append(v_reasons, 'pair_too_far');
    END IF;
  END IF;

  INSERT INTO public.attendance_proofs
    (flex_match_id, user_id, kind, scanner_id, decision, confidence,
     pair_distance_m, geo_result, reasons,
     signals)
  VALUES (
    _match_id, v_actor, 'flex_scan', v_actor, v_dec, v_conf,
    v_pair_m::integer, v_geo, v_reasons,
    jsonb_build_object('step', v_matched,
                       'scanner_accuracy_m', v_sacc));

  -- An ACCEPT stamps both columns in one statement (v1 shape: the scanner is
  -- present, and the issuer is present because its live code was read from
  -- its device). Review never stamps.
  IF v_dec = 'accept' THEN
    UPDATE public.flex_matches
       SET side_a_scanned_at = now(),
           side_b_scanned_at = COALESCE(side_b_scanned_at, now())
     WHERE id = _match_id AND side_a_scanned_at IS NULL;

    SELECT * INTO v_match FROM public.flex_matches WHERE id = _match_id;
    IF v_match.side_a_scanned_at IS NOT NULL AND v_match.side_b_scanned_at IS NOT NULL
       AND v_match.status = 'accepted' THEN
      UPDATE public.flex_matches SET status = 'attended' WHERE id = _match_id;
      SELECT * INTO v_match FROM public.flex_matches WHERE id = _match_id;
    END IF;
  ELSE
    SELECT * INTO v_match FROM public.flex_matches WHERE id = _match_id;
  END IF;

  RETURN jsonb_build_object(
    'side', v_side,
    'already_scanned', false,
    'side_a_scanned_at', v_match.side_a_scanned_at,
    'side_b_scanned_at', v_match.side_b_scanned_at,
    'both_scanned', (v_match.side_a_scanned_at IS NOT NULL AND v_match.side_b_scanned_at IS NOT NULL),
    'status', v_match.status,
    'decision', v_dec,
    'confidence', v_conf,
    'reasons', to_jsonb(v_reasons));
END;
$$;

REVOKE ALL ON FUNCTION public.record_flex_scan(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_flex_scan(uuid, text, jsonb) TO authenticated;

-- --------------------------------------------------------------------------
-- 7) Old (uuid, uuid) signature: kept as a wrapper that fails loudly with an
--    upgrade message so old clients show "update the app", not a 42501.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_flex_scan(_match_id uuid, _token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'FLEX_CODE_UPGRADE_REQUIRED' USING ERRCODE = '42501';
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.record_flex_scan(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_flex_scan(uuid, uuid) TO authenticated;

-- --------------------------------------------------------------------------
-- 8) FR-G02 retention (T091 review fix). The issuer's coordinates are a
--    TRANSIENT input to the pair-distance check: `record_flex_scan` only
--    honours them for 10 minutes (`issuer_geo_at < now() - interval '10
--    minutes'` → review). They must not become a lasting record, so this sweep
--    nulls lat/lng/at once the row is older than the 24 h presence TTL. The
--    secret row itself is kept — the HMAC code still needs it.
--
--    Scanner coordinates are never stored (only `pair_distance_m`), so this is
--    the only raw coordinate the Flex ceremony persists. Nulling all three
--    columns also makes the sweep idempotent (a purged row stops matching).
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_flex_issuer_geo()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_n integer;
BEGIN
  UPDATE public.flex_match_secrets
     SET issuer_lat = NULL, issuer_lng = NULL, issuer_geo_at = NULL
   WHERE issuer_geo_at IS NOT NULL
     AND issuer_geo_at < now() - interval '24 hours';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

COMMENT ON FUNCTION public.purge_flex_issuer_geo() IS
  'Spec 015 T070/T091 — nulls Flex issuer coordinates older than the 24 h '
  'retention window (FR-G02: raw coordinates are never a lasting record). '
  'service_role only.';

REVOKE ALL ON FUNCTION public.purge_flex_issuer_geo() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_flex_issuer_geo() TO service_role;

DO $$
DECLARE _jobid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'purge-flex-issuer-geo';
    IF _jobid IS NOT NULL THEN
      PERFORM cron.unschedule(_jobid);
    END IF;
    PERFORM cron.schedule(
      'purge-flex-issuer-geo',
      '20 18 * * *',
      $c$SELECT public.purge_flex_issuer_geo();$c$
    );
  END IF;
END $$;

COMMIT;
