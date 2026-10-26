-- 024 T035 (M3): league fixture media RPCs.
-- Source: specs/024-team-league-phase-a/tasks.md T035; plan.md "RLS and SECURITY DEFINER rules" and "Data model";
-- spec FR-031 (pasted https links only), FR-032 (allow-listed hosts), FR-034 (no private data), FR-035 (RLS + projection).
-- Forward-only. Functions only: no table DDL, no DROP, no TRUNCATE, no storage, no file surface.
-- Writes come only through the staff RPCs below (M1 gave league_fixture_media no client policy or grant).
-- Public reads come only through list_public_league_fixture_media, which returns kind, url, label for published rows.
-- Host allow-list: league_media_host_allowed(text) MUST match LEAGUE_MEDIA_HOST_ALLOWLIST in src/lib/leagues/media-url.ts.
-- The static test src/test/league-media-rpc-static.test.ts fails if the two lists drift apart.
-- Live verification (owner-gated apply, T055; read-only SELECTs):
--   select proname, prosecdef, proconfig from pg_proc
--    where proname in ('staff_add_league_fixture_media','staff_remove_league_fixture_media',
--                      'list_public_league_fixture_media','list_league_fixture_media_staff','league_media_host_allowed');
--   select grantee, routine_name, privilege_type from information_schema.routine_privileges
--    where routine_schema = 'public' and routine_name like '%league_fixture_media%';

SET lock_timeout = '8s';

-- ---------------------------------------------------------------------------
-- 1) league_media_host_allowed(p_host): exact, case-insensitive host allow-list (FR-032).
-- Takes a host without scheme, port or path. Immutable, so it is cheap and safe to call from any RPC.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.league_media_host_allowed(p_host text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT lower(coalesce(p_host, '')) = ANY (ARRAY[
    'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'photos.app.goo.gl', 'photos.google.com'
  ]::text[])
$$;

-- ---------------------------------------------------------------------------
-- 2) staff_add_league_fixture_media: add one pasted link to a fixture (FR-031, FR-032, FR-035).
-- Caller: ILWIR admin, tournament_manager, or an active league staff grant with the media stage for this league.
-- Validation mirrors validateLeagueMediaUrl: trimmed, https only (scheme is case-insensitive), 2048 characters
-- at most, no credentials, host on the allow-list after dropping any port. Label 1 to 60 characters.
-- Returns the new row id. Writes one audit row.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_add_league_fixture_media(
  p_fixture_id uuid,
  p_kind text,
  p_url text,
  p_label text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_actor_email text;
  v_league uuid;
  v_url text := btrim(coalesce(p_url, ''));
  v_label text := btrim(coalesce(p_label, ''));
  v_authority text;
  v_host text;
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'forbidden: sign in required' USING ERRCODE = '42501';
  END IF;

  SELECT s.league_id INTO v_league
    FROM public.league_fixtures f
    JOIN public.league_seasons s ON s.id = f.season_id
   WHERE f.id = p_fixture_id;
  IF v_league IS NULL THEN
    RAISE EXCEPTION 'fixture not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.has_role(v_actor, 'admin'::public.app_role)
    OR public.has_role(v_actor, 'tournament_manager'::public.app_role)
    OR public.is_league_staff(v_league, 'media')
  ) THEN
    RAISE EXCEPTION 'forbidden: league media staff or competition staff only' USING ERRCODE = '42501';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('full_match', 'veo', 'gallery') THEN
    RAISE EXCEPTION 'kind must be full_match, veo or gallery' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_url) = 0 OR char_length(v_url) > 2048 THEN
    RAISE EXCEPTION 'url must be 1 to 2048 characters' USING ERRCODE = '22023';
  END IF;
  IF NOT (lower(v_url) LIKE 'https://%') THEN
    RAISE EXCEPTION 'url must use https' USING ERRCODE = '22023';
  END IF;

  -- Authority runs to the first '/', '?', '#' or backslash. WHATWG treats a backslash as a path delimiter for https.
  v_authority := substring(lower(v_url) from '^https://([^/?#\\]*)');
  IF v_authority IS NULL OR v_authority LIKE '%@%' THEN
    RAISE EXCEPTION 'url must not carry credentials' USING ERRCODE = '22023';
  END IF;
  v_host := regexp_replace(v_authority, ':[0-9]*$', '');
  IF NOT public.league_media_host_allowed(v_host) THEN
    RAISE EXCEPTION 'host is not on the league media allow-list' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_label) < 1 OR char_length(v_label) > 60 THEN
    RAISE EXCEPTION 'label must be 1 to 60 characters' USING ERRCODE = '22023';
  END IF;

  -- Store the scheme in canonical lower case, so the table's https:// check holds for any input casing.
  v_url := 'https://' || substring(v_url from 9);

  INSERT INTO public.league_fixture_media (fixture_id, kind, url, label, added_by)
  VALUES (p_fixture_id, p_kind, v_url, v_label, v_actor)
  RETURNING id INTO v_id;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor, v_actor_email, 'league_fixture_media.add', 'league_fixture_media', v_id::text,
    jsonb_build_object('fixture_id', p_fixture_id, 'league_id', v_league, 'kind', p_kind, 'url', v_url, 'label', v_label)
  );

  RETURN v_id;
END
$$;

-- ---------------------------------------------------------------------------
-- 3) staff_remove_league_fixture_media: delete one link with a reason of at least 8 characters (FR-035).
-- Same caller gate as the add. Writes one audit row that keeps the removed url and the reason.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_remove_league_fixture_media(p_media_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_actor_email text;
  v_league uuid;
  v_row public.league_fixture_media%ROWTYPE;
  v_reason text := btrim(coalesce(p_reason, ''));
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'forbidden: sign in required' USING ERRCODE = '42501';
  END IF;

  SELECT m.* INTO v_row FROM public.league_fixture_media m WHERE m.id = p_media_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'media link not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT s.league_id INTO v_league
    FROM public.league_fixtures f
    JOIN public.league_seasons s ON s.id = f.season_id
   WHERE f.id = v_row.fixture_id;

  IF NOT (
    public.has_role(v_actor, 'admin'::public.app_role)
    OR public.has_role(v_actor, 'tournament_manager'::public.app_role)
    OR public.is_league_staff(v_league, 'media')
  ) THEN
    RAISE EXCEPTION 'forbidden: league media staff or competition staff only' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_reason) < 8 THEN
    RAISE EXCEPTION 'reason must be at least 8 characters' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.league_fixture_media WHERE id = p_media_id;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES (
    v_actor, v_actor_email, 'league_fixture_media.remove', 'league_fixture_media', p_media_id::text,
    jsonb_build_object(
      'fixture_id', v_row.fixture_id, 'league_id', v_league, 'kind', v_row.kind,
      'url', v_row.url, 'label', v_row.label, 'reason', v_reason
    )
  );
END
$$;

-- ---------------------------------------------------------------------------
-- 4) list_public_league_fixture_media: the public projection (FR-035, FR-034).
-- Returns kind, url, label only, for published rows on a fixture whose season and league are publicly visible.
-- Visibility mirrors the anon season policy ("seasons public read", 20260906060000): season not draft,
-- league approved and not draft. Never returns added_by, the row id or any member data.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_public_league_fixture_media(p_fixture_id uuid)
RETURNS TABLE (kind text, url text, label text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT m.kind, m.url, m.label
    FROM public.league_fixture_media m
    JOIN public.league_fixtures f ON f.id = m.fixture_id
    JOIN public.league_seasons s ON s.id = f.season_id
    JOIN public.leagues l ON l.id = s.league_id
   WHERE m.fixture_id = p_fixture_id
     AND m.is_published
     AND s.status <> 'draft'::public.league_season_status
     AND l.review_status = 'approved'::public.competition_review_status
     AND l.status <> 'draft'::public.league_status
   ORDER BY m.created_at, m.id
$$;

-- ---------------------------------------------------------------------------
-- 5) list_league_fixture_media_staff: the staff panel's list, with the row id needed for removal.
-- Same caller gate as the add. No added_by.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_league_fixture_media_staff(p_fixture_id uuid)
RETURNS TABLE (id uuid, kind text, url text, label text, created_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_league uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'forbidden: sign in required' USING ERRCODE = '42501';
  END IF;

  SELECT s.league_id INTO v_league
    FROM public.league_fixtures f
    JOIN public.league_seasons s ON s.id = f.season_id
   WHERE f.id = p_fixture_id;
  IF v_league IS NULL THEN
    RAISE EXCEPTION 'fixture not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.has_role(v_actor, 'admin'::public.app_role)
    OR public.has_role(v_actor, 'tournament_manager'::public.app_role)
    OR public.is_league_staff(v_league, 'media')
  ) THEN
    RAISE EXCEPTION 'forbidden: league media staff or competition staff only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT m.id, m.kind, m.url, m.label, m.created_at
      FROM public.league_fixture_media m
     WHERE m.fixture_id = p_fixture_id
     ORDER BY m.created_at, m.id;
END
$$;

-- ---------------------------------------------------------------------------
-- 6) Grants: revoke from every role first, then grant only what each caller needs.
-- The public read is the only function anon may execute. Everything else is authenticated only.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.staff_add_league_fixture_media(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_add_league_fixture_media(uuid, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_remove_league_fixture_media(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_remove_league_fixture_media(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.list_league_fixture_media_staff(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_league_fixture_media_staff(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.list_public_league_fixture_media(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_league_fixture_media(uuid) TO anon, authenticated;
