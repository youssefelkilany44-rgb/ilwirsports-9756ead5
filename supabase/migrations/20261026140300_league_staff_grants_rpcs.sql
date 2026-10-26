-- 024 T039 (M4): league staff grant RPCs.
-- Source: specs/024-team-league-phase-a/tasks.md T039; spec FR-024, FR-025, FR-026; journey A6.
-- Forward-only. Functions only: no table DDL, no DROP, no TRUNCATE, no DELETE.
-- Writes come only through these RPCs (M1 gave league_staff_grants no INSERT/UPDATE/DELETE policy).
-- Every RPC is gated on the ILWIR admin role. League staff never reach these functions with a write.
-- Live verification (owner-gated apply, T055; read-only SELECTs):
--   select proname, prosecdef, proconfig from pg_proc
--    where proname in ('grant_league_staff','revoke_league_staff','my_league_staff_grants',
--                      'list_league_staff_grants','set_league_tiebreak_version');
--   select grantee, privilege_type from information_schema.routine_privileges
--    where routine_schema = 'public' and routine_name like '%league_staff%';

SET lock_timeout = '8s';

-- ---------------------------------------------------------------------------
-- 1) grant_league_staff: ILWIR admin grants a set of league stages for one league.
-- admin is not a stage and is refused by name. One active grant per league and user.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_league_staff(
  p_league_id uuid,
  p_user_id uuid,
  p_stages text[],
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_actor_email text;
  v_stages text[];
  v_id uuid;
BEGIN
  IF v_actor IS NULL OR NOT public.has_role(v_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden: ILWIR admin only' USING ERRCODE = '42501';
  END IF;
  IF p_league_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'league and user are required' USING ERRCODE = '22004';
  END IF;
  IF p_stages IS NULL OR cardinality(p_stages) = 0 THEN
    RAISE EXCEPTION 'a grant needs at least one stage' USING ERRCODE = '22023';
  END IF;
  IF 'admin' = ANY (p_stages) THEN
    RAISE EXCEPTION 'admin is not a league stage and cannot be granted' USING ERRCODE = '22023';
  END IF;
  IF NOT (p_stages <@ ARRAY['setup', 'teams', 'fixtures', 'results', 'disputes', 'media', 'close']::text[]) THEN
    RAISE EXCEPTION 'unknown stage in grant' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(DISTINCT s ORDER BY s) INTO v_stages FROM unnest(p_stages) AS s;
  IF p_expires_at IS NOT NULL AND p_expires_at <= now() THEN
    RAISE EXCEPTION 'expiry must be in the future' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.leagues WHERE id = p_league_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'league not found' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM auth.users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user not found' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.league_staff_grants g
     WHERE g.league_id = p_league_id AND g.user_id = p_user_id AND g.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'an active grant exists for this user and league; revoke it first' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.league_staff_grants (league_id, user_id, stages, granted_by, expires_at)
  VALUES (p_league_id, p_user_id, v_stages, v_actor, p_expires_at)
  RETURNING id INTO v_id;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor, v_actor_email, 'league_staff.grant', 'league_staff_grant', v_id::text,
    jsonb_build_object('league_id', p_league_id, 'user_id', p_user_id, 'stages', v_stages, 'expires_at', p_expires_at)
  );

  RETURN v_id;
END
$$;

-- ---------------------------------------------------------------------------
-- 2) revoke_league_staff: ILWIR admin revokes one grant. Reason is at least 8 characters after trimming.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_league_staff(p_grant_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_actor_email text;
  v_league uuid;
  v_user uuid;
  v_reason text := btrim(coalesce(p_reason, ''));
BEGIN
  IF v_actor IS NULL OR NOT public.has_role(v_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden: ILWIR admin only' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 8 THEN
    RAISE EXCEPTION 'reason must be at least 8 characters' USING ERRCODE = '22023';
  END IF;

  UPDATE public.league_staff_grants g
     SET revoked_at = now()
   WHERE g.id = p_grant_id AND g.revoked_at IS NULL
  RETURNING g.league_id, g.user_id INTO v_league, v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'grant not found or already revoked' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor, v_actor_email, 'league_staff.revoke', 'league_staff_grant', p_grant_id::text,
    jsonb_build_object('league_id', v_league, 'user_id', v_user, 'reason', v_reason)
  );
END
$$;

-- ---------------------------------------------------------------------------
-- 3) my_league_staff_grants: the caller's own grants only. Empty for anonymous callers.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_league_staff_grants()
RETURNS SETOF public.league_staff_grants
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT g.*
    FROM public.league_staff_grants g
   WHERE g.user_id = (SELECT auth.uid())
     AND (SELECT auth.uid()) IS NOT NULL
   ORDER BY g.created_at DESC
$$;

-- ---------------------------------------------------------------------------
-- 4) list_league_staff_grants: ILWIR admin reads every grant on one league (for the A6 grant UI).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_league_staff_grants(p_league_id uuid)
RETURNS SETOF public.league_staff_grants
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.has_role((SELECT auth.uid()), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden: ILWIR admin only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT g.*
      FROM public.league_staff_grants g
     WHERE g.league_id = p_league_id
     ORDER BY g.created_at DESC;
END
$$;

-- ---------------------------------------------------------------------------
-- 5) set_league_tiebreak_version: ILWIR admin only (FR-037). Staff cannot change it.
-- Allow-list matches the CHECK constraint added in M1.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_league_tiebreak_version(p_season_id uuid, p_version text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_actor_email text;
  v_before text;
BEGIN
  IF v_actor IS NULL OR NOT public.has_role(v_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden: ILWIR admin only' USING ERRCODE = '42501';
  END IF;
  IF p_version IS NULL OR p_version NOT IN ('v1-pts-gd-gs-h2h', 'v2-pts-gd-gs-h2h-fairplay') THEN
    RAISE EXCEPTION 'unknown tiebreak version' USING ERRCODE = '22023';
  END IF;

  SELECT s.tiebreak_version INTO v_before FROM public.league_seasons s WHERE s.id = p_season_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'season not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.league_seasons SET tiebreak_version = p_version WHERE id = p_season_id;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor, v_actor_email, 'league_season.tiebreak_version', 'league_season', p_season_id::text,
    jsonb_build_object('from', v_before, 'to', p_version)
  );
END
$$;

-- ---------------------------------------------------------------------------
-- Privileges: nobody but signed-in users may call these. Anonymous callers and PUBLIC get nothing.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.grant_league_staff(uuid, uuid, text[], timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_league_staff(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.my_league_staff_grants() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_league_staff_grants(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_league_tiebreak_version(uuid, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.grant_league_staff(uuid, uuid, text[], timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_league_staff(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_league_staff_grants() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_league_staff_grants(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_league_tiebreak_version(uuid, text) TO authenticated;
