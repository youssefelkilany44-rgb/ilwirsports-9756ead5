-- P2-07: create pending-review leagues atomically without breaking deployed callers.
-- The original eleven-argument RPC remains untouched. A distinct name avoids
-- PostgreSQL and PostgREST overload resolution, including the legacy defaults.
-- Apply this migration and confirm the PostgREST schema cache before deploying
-- the new caller. Rolling the app back remains compatible with the old RPC;
-- do not remove this RPC until no new caller can still be serving traffic.
-- No table or data changes. Execute and record migration tracking atomically.

BEGIN;
SET LOCAL lock_timeout = '8s';

DO $$
DECLARE
  v_legacy oid := pg_catalog.to_regprocedure(
    'public.create_league_with_lifecycle_audit(text,text,text,text,text,text,text,uuid,uuid,jsonb,text)'
  );
BEGIN
  IF v_legacy IS NULL OR (
    SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'create_league_with_lifecycle_audit'
  ) <> 1 THEN
    RAISE EXCEPTION 'LEAGUE_CREATE_LEGACY_SIGNATURE_DRIFT';
  END IF;
  IF NOT pg_catalog.has_function_privilege('service_role', v_legacy, 'EXECUTE')
     OR pg_catalog.has_function_privilege('anon', v_legacy, 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', v_legacy, 'EXECUTE') THEN
    RAISE EXCEPTION 'LEAGUE_CREATE_LEGACY_PRIVILEGE_DRIFT';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'create_league_with_lifecycle_audit_v2'
  ) THEN
    RAISE EXCEPTION 'LEAGUE_CREATE_V2_NAME_CONFLICT';
  END IF;
END;
$$;

CREATE FUNCTION public.create_league_with_lifecycle_audit_v2(
  p_name text,
  p_slug text,
  p_sport text,
  p_format text,
  p_city text,
  p_region text,
  p_description text,
  p_club_id uuid,
  p_actor_id uuid,
  p_sport_config jsonb,
  p_play_format text,
  p_review_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_league public.leagues%ROWTYPE;
  v_audit_started boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_actor_id IS NULL OR char_length(btrim(coalesce(p_name, ''))) < 2
     OR char_length(btrim(coalesce(p_slug, ''))) < 2
     OR char_length(btrim(coalesce(p_sport, ''))) < 2
     OR coalesce(p_format, '') NOT IN ('team', 'flex_singles', 'flex_doubles') THEN
    RAISE EXCEPTION 'LEAGUE_CREATE_INPUT_INVALID' USING ERRCODE = '22023';
  END IF;
  -- A caller may not invent a review state. Only these two exist for a new league.
  IF p_review_status IS NULL OR p_review_status NOT IN ('approved', 'pending_review') THEN
    RAISE EXCEPTION 'LEAGUE_CREATE_REVIEW_STATUS_INVALID' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.leagues (
    name, slug, sport, format, city, region, description, club_id,
    organizer_id, organizer_user_id, sport_config, play_format, status, review_status
  ) VALUES (
    btrim(p_name), btrim(p_slug), btrim(p_sport), p_format, p_city, p_region, p_description, p_club_id,
    p_actor_id, p_actor_id, coalesce(p_sport_config, '{}'::jsonb), p_play_format, 'draft'::public.league_status,
    p_review_status::public.competition_review_status
  ) RETURNING * INTO v_league;

  IF p_format IN ('flex_singles', 'flex_doubles') THEN
    INSERT INTO public.league_divisions (league_id, code, name, min_rating, max_rating, sort)
    VALUES
      (v_league.id, 'E', 'Elite', 1800, NULL, 0),
      (v_league.id, 'A', 'Division A', 1600, 1799, 1),
      (v_league.id, 'B', 'Division B', 1400, 1599, 2),
      (v_league.id, 'C', 'Division C', NULL, 1399, 3),
      (v_league.id, 'V', 'Veterans', NULL, NULL, 4);
  END IF;

  v_audit_started := true;
  INSERT INTO public.admin_audit_log(actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor_id, 'league.create', 'leagues', v_league.id::text,
    jsonb_build_object('slug', v_league.slug, 'sport', v_league.sport, 'format', v_league.format,
                       'review_status', v_league.review_status)
  );
  v_audit_started := false;
  RETURN jsonb_build_object('ok', true, 'league', to_jsonb(v_league));
EXCEPTION WHEN OTHERS THEN
  IF v_audit_started THEN
    RETURN jsonb_build_object(
      'ok', false, 'audit_failed', true, 'trace_id', gen_random_uuid(),
      'message', 'Could not record the audit. Nothing changed.'
    );
  END IF;
  RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.create_league_with_lifecycle_audit_v2(
  text, text, text, text, text, text, text, uuid, uuid, jsonb, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_league_with_lifecycle_audit_v2(
  text, text, text, text, text, text, text, uuid, uuid, jsonb, text, text
) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
