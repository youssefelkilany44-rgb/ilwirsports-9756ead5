-- 022 Phase C.3 Task 2 — explicit lifecycle flags, public visibility, and guarded delete.
-- Forward-only, idempotent, and never applied to a live database by this task.
SET lock_timeout = '8s';

-- Existing open/active seasons retain the registration behaviour they already had.
-- Add nullable first so a replay cannot reset a deliberately closed registration flag.
ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.league_seasons
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.league_seasons
  ADD COLUMN IF NOT EXISTS registration_open boolean;
UPDATE public.league_seasons
   SET registration_open = status::text IN ('open', 'active')
 WHERE registration_open IS NULL;
ALTER TABLE public.league_seasons
  ALTER COLUMN registration_open SET DEFAULT false,
  ALTER COLUMN registration_open SET NOT NULL;

-- An entitlement must retain its competition owner even if a legacy path later
-- removes its team row. These nullable immutable snapshots are not foreign keys:
-- historical payment evidence must survive the league row it refers to.
ALTER TABLE public.order_entitlements
  ADD COLUMN IF NOT EXISTS competition_league_id uuid,
  ADD COLUMN IF NOT EXISTS competition_season_id uuid;
-- Live has trg_guard_order_entitlement, which freezes every UPDATE except pending -> fulfilled,
-- so the one-time snapshot backfill below would be refused (ORDER_ENTITLEMENT_BAD_TRANSITION).
-- It is switched off only around the backfill and switched back on in the same transaction:
-- if anything fails, the rollback restores the trigger too.
DO $bf$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.order_entitlements'::regclass
              AND tgname = 'trg_guard_order_entitlement') THEN
    EXECUTE 'ALTER TABLE public.order_entitlements DISABLE TRIGGER trg_guard_order_entitlement';
  END IF;
END $bf$;
UPDATE public.order_entitlements e
   SET competition_season_id = s.id,
       competition_league_id = s.league_id
  FROM public.league_teams t
  JOIN public.league_seasons s ON s.id = t.season_id
 WHERE e.kind = 'league_entry' AND e.target_id = t.id
   AND (e.competition_league_id IS NULL OR e.competition_season_id IS NULL);
UPDATE public.order_entitlements e
   SET competition_season_id = s.id,
       competition_league_id = s.league_id
  FROM public.league_seasons s
 WHERE e.kind = 'flex_entry' AND e.target_id = s.id
   AND (e.competition_league_id IS NULL OR e.competition_season_id IS NULL);
DO $bf$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.order_entitlements'::regclass
              AND tgname = 'trg_guard_order_entitlement') THEN
    EXECUTE 'ALTER TABLE public.order_entitlements ENABLE TRIGGER trg_guard_order_entitlement';
  END IF;
END $bf$;
CREATE INDEX IF NOT EXISTS order_entitlements_competition_idx
  ON public.order_entitlements(competition_league_id, competition_season_id);

-- Anonymous and ordinary signed-in discovery share the same public predicate.
-- Organizer/admin SELECT policies remain separate, so staff can still manage hidden
-- and archived records without publishing them.
DROP POLICY IF EXISTS "leagues public read approved" ON public.leagues;
DROP POLICY IF EXISTS "leagues public read" ON public.leagues;
CREATE POLICY "leagues public read approved"
  ON public.leagues FOR SELECT
  USING (
    review_status = 'approved'
    AND status <> 'draft'::public.league_status
    AND status <> 'archived'::public.league_status
    AND is_hidden = false
  );

DROP POLICY IF EXISTS "seasons readable by signed in" ON public.league_seasons;
DROP POLICY IF EXISTS "seasons public read" ON public.league_seasons;
CREATE POLICY "seasons public read"
  ON public.league_seasons FOR SELECT
  TO anon, authenticated
  USING (
    status <> 'draft'::public.league_season_status
    AND status <> 'archived'::public.league_season_status
    AND is_hidden = false
    AND EXISTS (
      SELECT 1 FROM public.leagues l
       WHERE l.id = league_id
         AND l.review_status = 'approved'
         AND l.status <> 'draft'::public.league_status
         AND l.status <> 'archived'::public.league_status
         AND l.is_hidden = false
    )
  );
GRANT SELECT ON public.league_seasons TO anon;

-- The service-role-backed flex projections bypass table RLS, so they must
-- repeat the same public visibility predicate themselves.
CREATE OR REPLACE FUNCTION public.list_public_flex_players(
  _season_id uuid DEFAULT NULL,
  _user_id uuid DEFAULT NULL,
  _user_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid, season_id uuid, user_id uuid, division_id uuid, rating numeric,
  rating_deviation numeric, status text, joined_at timestamptz, club_id uuid,
  display_name text, avatar_url text, display_tier text, club_name text,
  club_logo_url text, club_listing_kind text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT fp.id, fp.season_id, fp.user_id, fp.division_id, fp.rating,
         fp.rating_deviation, fp.status, fp.joined_at, fp.club_id,
         p.display_name, p.avatar_url, p.display_tier,
         c.name, c.logo_url, c.listing_kind
    FROM public.flex_players fp
    JOIN public.league_seasons s ON s.id = fp.season_id
    JOIN public.leagues l ON l.id = s.league_id
    LEFT JOIN public.profiles p ON p.id = fp.user_id AND p.is_public = true
    LEFT JOIN public.clubs c ON c.id = fp.club_id AND c.is_public = true AND c.suspended = false
   WHERE s.status::text NOT IN ('draft','archived') AND s.is_hidden = false
     AND l.status::text NOT IN ('draft','archived') AND l.is_hidden = false
     AND l.review_status = 'approved'::public.competition_review_status
     AND (_season_id IS NULL OR fp.season_id = _season_id)
     AND (_user_id IS NULL OR fp.user_id = _user_id)
     AND (_user_ids IS NULL OR fp.user_id = ANY(_user_ids))
     AND (p.id IS NOT NULL OR auth.uid() = fp.user_id);
$$;
REVOKE ALL ON FUNCTION public.list_public_flex_players(uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_flex_players(uuid, uuid, uuid[]) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.list_public_flex_rating_history(
  _user_id uuid,
  _limit integer DEFAULT 200
)
RETURNS TABLE (rating_after numeric, computed_at timestamptz, season_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT h.rating_after, h.computed_at, h.season_id
    FROM public.flex_rating_history h
    JOIN public.league_seasons s ON s.id = h.season_id
    JOIN public.leagues l ON l.id = s.league_id
    JOIN public.profiles p ON p.id = h.user_id AND p.is_public = true
   WHERE h.user_id = _user_id
     AND s.status::text NOT IN ('draft','archived') AND s.is_hidden = false
     AND l.status::text NOT IN ('draft','archived') AND l.is_hidden = false
     AND l.review_status = 'approved'::public.competition_review_status
   ORDER BY h.computed_at ASC
   LIMIT LEAST(GREATEST(COALESCE(_limit, 200), 1), 200);
$$;
REVOKE ALL ON FUNCTION public.list_public_flex_rating_history(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_flex_rating_history(uuid, integer) TO anon, authenticated, service_role;

-- Payment binding writes take the same parent/season locks as guarded deletion.
-- If deletion owns either lock first, checkout binding fails after the row is gone;
-- if checkout owns the locks first, deletion sees and blocks on the pending binding.
CREATE OR REPLACE FUNCTION public.guard_competition_entitlement_target()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_season_id uuid;
  v_league_id uuid;
  v_league_status text;
  v_status text;
  v_registration_open boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'ORDER_ENTITLEMENT_SERVER_ONLY' USING ERRCODE = '42501';
  END IF;

  IF NEW.kind = 'league_entry' THEN
    SELECT s.id, s.league_id
      INTO v_season_id, v_league_id
      FROM public.league_teams t
      JOIN public.league_seasons s ON s.id = t.season_id
     WHERE t.id = NEW.target_id;
  ELSIF NEW.kind = 'flex_entry' THEN
    SELECT s.id, s.league_id
      INTO v_season_id, v_league_id
      FROM public.league_seasons s
     WHERE s.id = NEW.target_id;
  ELSE
    RETURN NEW;
  END IF;
  IF v_season_id IS NULL OR v_league_id IS NULL THEN
    RAISE EXCEPTION 'COMPETITION_ENTRY_TARGET_NOT_FOUND' USING ERRCODE = '23503';
  END IF;

  SELECT l.status::text INTO v_league_status
    FROM public.leagues l WHERE l.id = v_league_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPETITION_ENTRY_TARGET_NOT_FOUND' USING ERRCODE = '23503';
  END IF;
  SELECT s.status::text, s.registration_open
    INTO v_status, v_registration_open
    FROM public.league_seasons s
   WHERE s.id = v_season_id AND s.league_id = v_league_id
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPETITION_ENTRY_TARGET_NOT_FOUND' USING ERRCODE = '23503';
  END IF;
  IF v_league_status IN ('archived', 'draft')
     OR v_registration_open IS DISTINCT FROM true
     OR (NEW.kind = 'league_entry' AND v_status <> 'open')
     OR (NEW.kind = 'flex_entry' AND v_status NOT IN ('open', 'active')) THEN
    RAISE EXCEPTION 'COMPETITION_REGISTRATION_CLOSED' USING ERRCODE = '55000';
  END IF;
  NEW.competition_league_id := v_league_id;
  NEW.competition_season_id := v_season_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_competition_entitlement_target() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_guard_competition_entitlement_target ON public.order_entitlements;
CREATE TRIGGER a_guard_competition_entitlement_target
  BEFORE INSERT ON public.order_entitlements
  FOR EACH ROW EXECUTE FUNCTION public.guard_competition_entitlement_target();

CREATE OR REPLACE FUNCTION public.guard_competition_entitlement_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.competition_league_id IS DISTINCT FROM OLD.competition_league_id
     OR NEW.competition_season_id IS DISTINCT FROM OLD.competition_season_id THEN
    RAISE EXCEPTION 'ORDER_ENTITLEMENT_COMPETITION_SNAPSHOT_IMMUTABLE' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_competition_entitlement_snapshot() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_competition_entitlement_snapshot ON public.order_entitlements;
CREATE TRIGGER guard_competition_entitlement_snapshot
  BEFORE UPDATE OF competition_league_id, competition_season_id ON public.order_entitlements
  FOR EACH ROW EXECUTE FUNCTION public.guard_competition_entitlement_snapshot();

-- register_league_team already takes the season row lock in its original
-- authoritative trigger; this additional pre-check applies the new lifecycle
-- flag at that same serialization point without replacing its price/roster rules.
CREATE OR REPLACE FUNCTION public.guard_league_team_registration_open()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_status text;
  v_registration_open boolean;
BEGIN
  SELECT s.status::text, s.registration_open
    INTO v_status, v_registration_open
    FROM public.league_seasons s WHERE s.id = NEW.season_id FOR UPDATE;
  IF NOT FOUND OR v_status <> 'open' OR v_registration_open IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Registration closed' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_league_team_registration_open() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_guard_league_team_registration_open ON public.league_teams;
CREATE TRIGGER a_guard_league_team_registration_open
  BEFORE INSERT ON public.league_teams
  FOR EACH ROW EXECUTE FUNCTION public.guard_league_team_registration_open();

-- Direct PostgREST flex_players inserts must obey the same locked registration
-- state as the server path. Paid entries are accepted only after the matching
-- server-created entitlement is fulfilled against a succeeded HitPay payment.
CREATE OR REPLACE FUNCTION public.guard_flex_player_registration_open()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_league_status text;
  v_league_hidden boolean;
  v_season_status text;
  v_season_hidden boolean;
  v_registration_open boolean;
  v_entry_fee integer;
  v_paid_binding boolean;
BEGIN
  SELECT l.status::text, l.is_hidden, s.status::text, s.is_hidden,
         s.registration_open, s.entry_fee_cents
    INTO v_league_status, v_league_hidden, v_season_status, v_season_hidden,
         v_registration_open, v_entry_fee
    FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
   WHERE s.id = NEW.season_id
   FOR SHARE OF l, s;
  IF NOT FOUND THEN RAISE EXCEPTION 'season_not_found' USING ERRCODE = '23503'; END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.order_entitlements e
      JOIN public.orders o ON o.id = e.order_id
      JOIN public.payments p ON p.order_id = o.id
     WHERE e.kind = 'flex_entry'
       AND e.target_id = NEW.season_id
       AND e.competition_season_id = NEW.season_id
       AND e.user_id = NEW.user_id
       AND e.state = 'fulfilled'
       AND o.status = 'paid'
       AND p.status = 'succeeded'
  ) INTO v_paid_binding;

  IF v_entry_fee > 0 THEN
    IF auth.role() IS DISTINCT FROM 'service_role' OR NOT v_paid_binding THEN
      RAISE EXCEPTION 'FLEX_ENTRY_PAYMENT_REQUIRED' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF auth.role() NOT IN ('authenticated', 'service_role')
     OR (auth.role() = 'authenticated' AND auth.uid() IS DISTINCT FROM NEW.user_id) THEN
    RAISE EXCEPTION 'FLEX_ENTRY_SELF_ONLY' USING ERRCODE = '42501';
  END IF;
  IF v_league_status IN ('draft','archived') OR v_season_status NOT IN ('open','active')
     OR v_league_hidden OR v_season_hidden OR v_registration_open IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'COMPETITION_REGISTRATION_CLOSED' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_flex_player_registration_open() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_guard_flex_player_registration_open ON public.flex_players;
CREATE TRIGGER a_guard_flex_player_registration_open
  BEFORE INSERT ON public.flex_players
  FOR EACH ROW EXECUTE FUNCTION public.guard_flex_player_registration_open();

-- Counts are read from server-owned payment bindings plus the real match records.
-- Pending bindings and pending team registrations block separately from paid entries.
CREATE OR REPLACE FUNCTION public.league_delete_counts(p_league_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  WITH seasons AS (
    SELECT s.id FROM public.league_seasons s WHERE s.league_id = p_league_id
  ), paid_orders AS (
    SELECT e.id
      FROM public.order_entitlements e
      JOIN public.orders o ON o.id = e.order_id
     WHERE (
       (e.kind = 'league_entry' AND (
          e.competition_league_id = p_league_id
          OR EXISTS (
          SELECT 1 FROM public.league_teams t JOIN seasons s ON s.id = t.season_id
           WHERE t.id = e.target_id
          )
       ))
       OR (e.kind = 'flex_entry' AND (
          e.competition_league_id = p_league_id
          OR EXISTS (SELECT 1 FROM seasons s WHERE s.id = e.target_id)
       ))
     )
       AND (
         o.status IN ('paid', 'refunded')
         OR EXISTS (
           SELECT 1 FROM public.payments p
            WHERE p.order_id = o.id AND p.status IN ('succeeded', 'refunded')
         )
       )
  ), pending_orders AS (
    SELECT e.id
      FROM public.order_entitlements e
      JOIN public.orders o ON o.id = e.order_id
     WHERE (
       (e.kind = 'league_entry' AND (
          e.competition_league_id = p_league_id
          OR EXISTS (
          SELECT 1 FROM public.league_teams t JOIN seasons s ON s.id = t.season_id
           WHERE t.id = e.target_id
          )
       ))
       OR (e.kind = 'flex_entry' AND (
          e.competition_league_id = p_league_id
          OR EXISTS (SELECT 1 FROM seasons s WHERE s.id = e.target_id)
       ))
     )
       AND (e.state = 'pending' OR e.state = 'fulfilled')
       AND NOT EXISTS (
         SELECT 1 FROM public.payments p
          WHERE p.order_id = o.id AND p.status IN ('succeeded', 'refunded')
       )
       AND o.status::text NOT IN ('cancelled', 'canceled', 'failed', 'abandoned', 'paid', 'refunded')
  ), team_pending AS (
    SELECT count(*)::integer AS n
      FROM public.league_teams t JOIN seasons s ON s.id = t.season_id
     WHERE t.status::text = 'pending_payment' AND t.amount_cents > 0
       AND NOT EXISTS (
         SELECT 1 FROM public.order_entitlements e
          WHERE e.kind = 'league_entry' AND e.target_id = t.id
       )
  ), fixture_counts AS (
    SELECT count(*) FILTER (
      WHERE f.status::text = 'played' OR f.home_score IS NOT NULL OR f.away_score IS NOT NULL
    )::integer AS played,
      count(*) FILTER (WHERE f.status::text IN ('scheduled','postponed')
        AND f.home_score IS NULL AND f.away_score IS NULL)::integer AS scheduled
      FROM public.league_fixtures f JOIN seasons s ON s.id = f.season_id
  ), flex_counts AS (
    SELECT count(*) FILTER (WHERE m.status IN ('attended', 'reported', 'confirmed', 'disputed')
        OR EXISTS (SELECT 1 FROM public.flex_match_results r WHERE r.match_id = m.id))::integer AS played,
      count(*) FILTER (WHERE m.status IN ('proposed','accepted'))::integer AS open
      FROM public.flex_matches m JOIN seasons s ON s.id = m.season_id
  ), live_entries AS (
    SELECT
      (SELECT count(*)::integer FROM public.league_teams t JOIN seasons s ON s.id=t.season_id
        WHERE t.status::text='confirmed') AS teams,
      (SELECT count(*)::integer FROM public.flex_players p JOIN seasons s ON s.id=p.season_id
        WHERE p.status::text='active') AS flex_players
  ), history_counts AS (
    -- Honour and history records keep season history. club_honours.season_id is
    -- ON DELETE SET NULL and the snapshot/acceptance/rating rows cascade, so a
    -- league delete must be refused while any of them exist.
    SELECT
      (SELECT count(*)::integer FROM public.club_honours h JOIN seasons s ON s.id=h.season_id) AS honours,
      (SELECT count(*)::integer FROM public.league_standings_snapshot x JOIN seasons s ON s.id=x.season_id)
        + (SELECT count(*)::integer FROM public.league_conduct_acceptances a JOIN seasons s ON s.id=a.season_id)
        + (SELECT count(*)::integer FROM public.flex_rating_history r JOIN seasons s ON s.id=r.season_id) AS history
  )
  SELECT jsonb_build_object(
    'season_count', (SELECT count(*)::integer FROM seasons),
    'paid_entry_count', (SELECT count(*)::integer FROM paid_orders),
    'pending_entry_count',
      (SELECT count(*)::integer FROM pending_orders) + (SELECT n FROM team_pending),
    'active_team_entry_count', (SELECT teams FROM live_entries),
    'active_flex_entry_count', (SELECT flex_players FROM live_entries),
    'played_fixture_count', (SELECT played FROM fixture_counts),
    'scheduled_fixture_count', (SELECT scheduled FROM fixture_counts),
    'played_flex_match_count', (SELECT played FROM flex_counts),
    'open_flex_match_count', (SELECT open FROM flex_counts),
    'honour_record_count', (SELECT honours FROM history_counts),
    'history_record_count', (SELECT history FROM history_counts)
  );
$$;
REVOKE ALL ON FUNCTION public.league_delete_counts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.league_delete_counts(uuid) TO service_role;

-- Shared, audited lifecycle mutation. The admin UI and MCP call the same RPC;
-- status/visibility flags cannot be changed through generic field patches.
CREATE OR REPLACE FUNCTION public.manage_league_lifecycle(
  p_action text,
  p_target_type text,
  p_target_id uuid,
  p_actor_id uuid,
  p_patch jsonb DEFAULT '{}'::jsonb,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_league public.leagues%ROWTYPE;
  v_season public.league_seasons%ROWTYPE;
  v_before jsonb;
  v_after jsonb;
  v_league_id uuid;
  v_key text;
  v_allowed text[];
  v_audit_started boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_actor_id IS NULL OR p_target_id IS NULL OR jsonb_typeof(coalesce(p_patch, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'LIFECYCLE_INPUT_INVALID' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'league' THEN
    SELECT * INTO v_league FROM public.leagues WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'League not found.'); END IF;
    v_before := to_jsonb(v_league);

    IF p_action = 'league.update' THEN
      v_allowed := ARRAY['name','sport','city','region','description','logo_url'];
      FOR v_key IN SELECT jsonb_object_keys(coalesce(p_patch, '{}'::jsonb)) LOOP
        IF NOT v_key = ANY(v_allowed) THEN RAISE EXCEPTION 'LIFECYCLE_PATCH_FIELD_NOT_ALLOWED' USING ERRCODE = '22023'; END IF;
      END LOOP;
      UPDATE public.leagues SET
        name = CASE WHEN p_patch ? 'name' THEN p_patch->>'name' ELSE name END,
        sport = CASE WHEN p_patch ? 'sport' THEN p_patch->>'sport' ELSE sport END,
        city = CASE WHEN p_patch ? 'city' THEN p_patch->>'city' ELSE city END,
        region = CASE WHEN p_patch ? 'region' THEN p_patch->>'region' ELSE region END,
        description = CASE WHEN p_patch ? 'description' THEN p_patch->>'description' ELSE description END,
        logo_url = CASE WHEN p_patch ? 'logo_url' THEN p_patch->>'logo_url' ELSE logo_url END
       WHERE id = p_target_id RETURNING to_jsonb(leagues) INTO v_after;
    ELSIF p_action = 'league.hide' THEN
      UPDATE public.leagues SET is_hidden = true WHERE id = p_target_id RETURNING to_jsonb(leagues) INTO v_after;
    ELSIF p_action = 'league.show' THEN
      UPDATE public.leagues SET is_hidden = false WHERE id = p_target_id RETURNING to_jsonb(leagues) INTO v_after;
    ELSIF p_action = 'league.archive' THEN
      PERFORM 1 FROM public.league_seasons s WHERE s.league_id = p_target_id ORDER BY s.id FOR UPDATE;
      UPDATE public.leagues SET status = 'archived'::public.league_status WHERE id = p_target_id
        RETURNING to_jsonb(leagues) INTO v_after;
      UPDATE public.league_seasons SET registration_open = false WHERE league_id = p_target_id;
    ELSE
      RAISE EXCEPTION 'LIFECYCLE_ACTION_INVALID' USING ERRCODE = '22023';
    END IF;

    v_audit_started := true;
    INSERT INTO public.admin_audit_log(actor_id, action, resource_type, resource_id, metadata)
      VALUES (p_actor_id, p_action, 'leagues', p_target_id::text,
        jsonb_build_object('before', v_before, 'after', v_after, 'patch', p_patch, 'reason', p_reason));
    v_audit_started := false;
    RETURN jsonb_build_object('ok', true, 'target_type', p_target_type, 'target_id', p_target_id, 'after', v_after);
  ELSIF p_target_type = 'season' THEN
    SELECT league_id INTO v_league_id FROM public.league_seasons WHERE id = p_target_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'Season not found.'); END IF;
    SELECT * INTO v_league FROM public.leagues WHERE id = v_league_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'League not found.'); END IF;
    SELECT * INTO v_season FROM public.league_seasons WHERE id = p_target_id AND league_id = v_league_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'Season not found.'); END IF;
    v_before := to_jsonb(v_season);

    IF p_action = 'season.update' THEN
      v_allowed := ARRAY['name','starts_at','ends_at','max_teams','code_of_conduct_md'];
      FOR v_key IN SELECT jsonb_object_keys(coalesce(p_patch, '{}'::jsonb)) LOOP
        IF NOT v_key = ANY(v_allowed) THEN RAISE EXCEPTION 'LIFECYCLE_PATCH_FIELD_NOT_ALLOWED' USING ERRCODE = '22023'; END IF;
      END LOOP;
      UPDATE public.league_seasons SET
        name = CASE WHEN p_patch ? 'name' THEN p_patch->>'name' ELSE name END,
        starts_at = CASE WHEN p_patch ? 'starts_at' THEN (p_patch->>'starts_at')::timestamptz ELSE starts_at END,
        ends_at = CASE WHEN p_patch ? 'ends_at' THEN (p_patch->>'ends_at')::timestamptz ELSE ends_at END,
        max_teams = CASE WHEN p_patch ? 'max_teams' THEN (p_patch->>'max_teams')::integer ELSE max_teams END,
        code_of_conduct_md = CASE WHEN p_patch ? 'code_of_conduct_md' THEN p_patch->>'code_of_conduct_md' ELSE code_of_conduct_md END
       WHERE id = p_target_id RETURNING to_jsonb(league_seasons) INTO v_after;
    ELSIF p_action = 'season.hide' THEN
      UPDATE public.league_seasons SET is_hidden = true WHERE id = p_target_id RETURNING to_jsonb(league_seasons) INTO v_after;
    ELSIF p_action = 'season.show' THEN
      UPDATE public.league_seasons SET is_hidden = false WHERE id = p_target_id RETURNING to_jsonb(league_seasons) INTO v_after;
    ELSIF p_action = 'season.archive' THEN
      UPDATE public.league_seasons SET status = 'archived'::public.league_season_status, registration_open = false
       WHERE id = p_target_id RETURNING to_jsonb(league_seasons) INTO v_after;
    ELSIF p_action = 'season.registration.open' THEN
      IF v_league.status::text IN ('archived','draft') OR v_season.status::text NOT IN ('open','active')
         OR v_league.is_hidden OR v_season.is_hidden THEN
        RAISE EXCEPTION 'REGISTRATION_CANNOT_OPEN_FOR_SEASON_STATE' USING ERRCODE = '55000';
      END IF;
      UPDATE public.league_seasons SET registration_open = true WHERE id = p_target_id
       RETURNING to_jsonb(league_seasons) INTO v_after;
    ELSIF p_action = 'season.registration.close' THEN
      UPDATE public.league_seasons SET registration_open = false WHERE id = p_target_id
       RETURNING to_jsonb(league_seasons) INTO v_after;
    ELSIF p_action = 'season.reopen' THEN
      IF char_length(btrim(coalesce(p_reason, ''))) < 8 THEN
        RAISE EXCEPTION 'REOPEN_REASON_REQUIRED' USING ERRCODE = '22023';
      END IF;
      IF v_season.status::text <> 'completed' THEN
        RAISE EXCEPTION 'ONLY_COMPLETED_SEASONS_CAN_REOPEN' USING ERRCODE = '55000';
      END IF;
      UPDATE public.league_seasons SET status = 'open'::public.league_season_status, registration_open = true
       WHERE id = p_target_id RETURNING to_jsonb(league_seasons) INTO v_after;
    ELSE
      RAISE EXCEPTION 'LIFECYCLE_ACTION_INVALID' USING ERRCODE = '22023';
    END IF;

    v_audit_started := true;
    INSERT INTO public.admin_audit_log(actor_id, action, resource_type, resource_id, metadata)
      VALUES (p_actor_id, p_action, 'league_seasons', p_target_id::text,
        jsonb_build_object('league_id', v_league_id, 'before', v_before, 'after', v_after, 'patch', p_patch, 'reason', p_reason));
    v_audit_started := false;
    RETURN jsonb_build_object('ok', true, 'target_type', p_target_type, 'target_id', p_target_id, 'after', v_after);
  ELSE
    RAISE EXCEPTION 'LIFECYCLE_TARGET_TYPE_INVALID' USING ERRCODE = '22023';
  END IF;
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
REVOKE ALL ON FUNCTION public.manage_league_lifecycle(text, text, uuid, uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_league_lifecycle(text, text, uuid, uuid, jsonb, text) TO service_role;

-- Existing user-facing createLeague/createFlexLeague/createSeason/createFlexSeason
-- server functions and the staff MCP tool all use these shared insert paths.
-- The audit row is part of the insert transaction, and flex divisions are seeded
-- by the same helper instead of a second TypeScript-only branch.
CREATE OR REPLACE FUNCTION public.create_league_with_lifecycle_audit(
  p_name text,
  p_slug text,
  p_sport text,
  p_format text,
  p_city text,
  p_region text,
  p_description text,
  p_club_id uuid,
  p_actor_id uuid,
  p_sport_config jsonb DEFAULT NULL,
  p_play_format text DEFAULT NULL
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
  INSERT INTO public.leagues (
    name, slug, sport, format, city, region, description, club_id,
    organizer_id, organizer_user_id, sport_config, play_format, status
  ) VALUES (
    btrim(p_name), btrim(p_slug), btrim(p_sport), p_format, p_city, p_region, p_description, p_club_id,
    p_actor_id, p_actor_id, coalesce(p_sport_config, '{}'::jsonb), p_play_format, 'draft'::public.league_status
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
    jsonb_build_object('slug', v_league.slug, 'sport', v_league.sport, 'format', v_league.format)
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
REVOKE ALL ON FUNCTION public.create_league_with_lifecycle_audit(text, text, text, text, text, text, text, uuid, uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_league_with_lifecycle_audit(text, text, text, text, text, text, text, uuid, uuid, jsonb, text) TO service_role;

CREATE OR REPLACE FUNCTION public.create_season_with_lifecycle_audit(
  p_league_id uuid,
  p_name text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_entry_fee_cents integer,
  p_currency text,
  p_max_teams integer,
  p_code_of_conduct_md text,
  p_status text,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_league public.leagues%ROWTYPE;
  v_season public.league_seasons%ROWTYPE;
  v_audit_started boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_actor_id IS NULL OR char_length(btrim(coalesce(p_name, ''))) < 2
     OR p_entry_fee_cents < 0 OR p_max_teams < 2
     OR p_status NOT IN ('draft', 'open', 'active', 'completed') THEN
    RAISE EXCEPTION 'SEASON_CREATE_INPUT_INVALID' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_league FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LEAGUE_NOT_FOUND' USING ERRCODE = '23503'; END IF;
  IF v_league.status::text = 'archived' THEN
    RAISE EXCEPTION 'LEAGUE_ARCHIVED' USING ERRCODE = '55000';
  END IF;
  INSERT INTO public.league_seasons (
    league_id, name, starts_at, ends_at, entry_fee_cents, currency,
    max_teams, code_of_conduct_md, status, registration_open
  ) VALUES (
    p_league_id, btrim(p_name), p_starts_at, p_ends_at, p_entry_fee_cents,
    coalesce(nullif(p_currency, ''), 'MYR'), p_max_teams, p_code_of_conduct_md,
    p_status::public.league_season_status, p_status IN ('open', 'active')
  ) RETURNING * INTO v_season;
  v_audit_started := true;
  INSERT INTO public.admin_audit_log(actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor_id, 'season.create', 'league_seasons', v_season.id::text,
    jsonb_build_object('league_id', p_league_id, 'status', v_season.status, 'registration_open', v_season.registration_open)
  );
  v_audit_started := false;
  RETURN jsonb_build_object('ok', true, 'season', to_jsonb(v_season));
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
REVOKE ALL ON FUNCTION public.create_season_with_lifecycle_audit(uuid, text, timestamptz, timestamptz, integer, text, integer, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_season_with_lifecycle_audit(uuid, text, timestamptz, timestamptz, integer, text, integer, text, text, uuid) TO service_role;

-- Deletion and its audit record are one statement/transaction. An audit error raises
-- before DELETE and rolls the whole call back; no best-effort audit path is used.
CREATE OR REPLACE FUNCTION public.delete_league_if_unused(p_league_id uuid, p_actor_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_league public.leagues%ROWTYPE;
  v_counts jsonb;
  v_paid integer;
  v_pending integer;
  v_active_teams integer;
  v_active_flex integer;
  v_fixtures integer;
  v_scheduled integer;
  v_flex integer;
  v_open_flex integer;
  v_honours integer;
  v_history integer;
  v_blockers text[] := ARRAY[]::text[];
  v_reason text;
  v_deleted integer;
  v_audit_started boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'ADMIN_ACTOR_REQUIRED' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_league FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'deleted', false, 'reason', 'This league could not be found.');
  END IF;
  PERFORM 1 FROM public.league_seasons s
   WHERE s.league_id = p_league_id ORDER BY s.id FOR UPDATE;

  -- Serialize concurrent joins, fixture/match result writers, checkouts and
  -- payment settlement before taking the final counts. FK inserts also need a
  -- key-share lock on these parent rows and therefore cannot race the cascade.
  PERFORM 1 FROM public.league_teams t JOIN public.league_seasons s ON s.id=t.season_id
   WHERE s.league_id=p_league_id ORDER BY t.id FOR UPDATE OF t;
  PERFORM 1 FROM public.flex_players fp JOIN public.league_seasons s ON s.id=fp.season_id
   WHERE s.league_id=p_league_id ORDER BY fp.id FOR UPDATE OF fp;
  PERFORM 1 FROM public.league_fixtures f JOIN public.league_seasons s ON s.id=f.season_id
   WHERE s.league_id=p_league_id ORDER BY f.id FOR UPDATE OF f;
  PERFORM 1 FROM public.flex_matches m JOIN public.league_seasons s ON s.id=m.season_id
   WHERE s.league_id=p_league_id ORDER BY m.id FOR UPDATE OF m;
  PERFORM 1 FROM public.flex_match_results r JOIN public.flex_matches m ON m.id=r.match_id
       JOIN public.league_seasons s ON s.id=m.season_id
   WHERE s.league_id=p_league_id ORDER BY r.id FOR UPDATE OF r;
  PERFORM 1 FROM public.order_entitlements e
   WHERE e.competition_league_id=p_league_id
      OR (e.kind='league_entry' AND EXISTS (
        SELECT 1 FROM public.league_teams t JOIN public.league_seasons s ON s.id=t.season_id
         WHERE t.id=e.target_id AND s.league_id=p_league_id))
      OR (e.kind='flex_entry' AND EXISTS (
        SELECT 1 FROM public.league_seasons s WHERE s.id=e.target_id AND s.league_id=p_league_id))
   ORDER BY e.id FOR UPDATE;
  PERFORM 1 FROM public.orders o WHERE EXISTS (
    SELECT 1 FROM public.order_entitlements e
     WHERE e.order_id=o.id AND (e.competition_league_id=p_league_id
       OR (e.kind='league_entry' AND EXISTS (
         SELECT 1 FROM public.league_teams t JOIN public.league_seasons s ON s.id=t.season_id
          WHERE t.id=e.target_id AND s.league_id=p_league_id))
       OR (e.kind='flex_entry' AND EXISTS (
         SELECT 1 FROM public.league_seasons s WHERE s.id=e.target_id AND s.league_id=p_league_id)))
  ) ORDER BY o.id FOR UPDATE;
  PERFORM 1 FROM public.payments p JOIN public.orders o ON o.id=p.order_id
   WHERE EXISTS (SELECT 1 FROM public.order_entitlements e
     WHERE e.order_id=o.id AND (e.competition_league_id=p_league_id
       OR (e.kind='league_entry' AND EXISTS (
         SELECT 1 FROM public.league_teams t JOIN public.league_seasons s ON s.id=t.season_id
          WHERE t.id=e.target_id AND s.league_id=p_league_id))
       OR (e.kind='flex_entry' AND EXISTS (
         SELECT 1 FROM public.league_seasons s WHERE s.id=e.target_id AND s.league_id=p_league_id))))
   ORDER BY p.id FOR UPDATE OF p;

  v_counts := public.league_delete_counts(p_league_id);
  v_paid := coalesce((v_counts->>'paid_entry_count')::integer, 0);
  v_pending := coalesce((v_counts->>'pending_entry_count')::integer, 0);
  v_active_teams := coalesce((v_counts->>'active_team_entry_count')::integer, 0);
  v_active_flex := coalesce((v_counts->>'active_flex_entry_count')::integer, 0);
  v_fixtures := coalesce((v_counts->>'played_fixture_count')::integer, 0);
  v_scheduled := coalesce((v_counts->>'scheduled_fixture_count')::integer, 0);
  v_flex := coalesce((v_counts->>'played_flex_match_count')::integer, 0);
  v_open_flex := coalesce((v_counts->>'open_flex_match_count')::integer, 0);
  v_honours := coalesce((v_counts->>'honour_record_count')::integer, 0);
  v_history := coalesce((v_counts->>'history_record_count')::integer, 0);
  IF v_paid > 0 THEN v_blockers := array_append(v_blockers, v_paid || CASE WHEN v_paid=1 THEN ' paid entry' ELSE ' paid entries' END); END IF;
  IF v_pending > 0 THEN v_blockers := array_append(v_blockers, v_pending || CASE WHEN v_pending=1 THEN ' pending checkout' ELSE ' pending checkouts' END); END IF;
  IF v_active_teams > 0 THEN v_blockers := array_append(v_blockers, v_active_teams || CASE WHEN v_active_teams=1 THEN ' confirmed team entry' ELSE ' confirmed team entries' END); END IF;
  IF v_active_flex > 0 THEN v_blockers := array_append(v_blockers, v_active_flex || CASE WHEN v_active_flex=1 THEN ' active Flex entry' ELSE ' active Flex entries' END); END IF;
  IF v_fixtures > 0 THEN v_blockers := array_append(v_blockers, v_fixtures || CASE WHEN v_fixtures=1 THEN ' played fixture' ELSE ' played fixtures' END); END IF;
  IF v_scheduled > 0 THEN v_blockers := array_append(v_blockers, v_scheduled || CASE WHEN v_scheduled=1 THEN ' scheduled fixture' ELSE ' scheduled fixtures' END); END IF;
  IF v_flex > 0 THEN v_blockers := array_append(v_blockers, v_flex || CASE WHEN v_flex=1 THEN ' played Flex match' ELSE ' played Flex matches' END); END IF;
  IF v_open_flex > 0 THEN v_blockers := array_append(v_blockers, v_open_flex || CASE WHEN v_open_flex=1 THEN ' open Flex match' ELSE ' open Flex matches' END); END IF;
  IF v_honours > 0 THEN v_blockers := array_append(v_blockers, v_honours || CASE WHEN v_honours=1 THEN ' club honour record' ELSE ' club honour records' END); END IF;
  IF v_history > 0 THEN v_blockers := array_append(v_blockers, v_history || CASE WHEN v_history=1 THEN ' history record' ELSE ' history records' END); END IF;
  IF cardinality(v_blockers) > 0 THEN
    v_reason :='This league cannot be deleted because it has ' || array_to_string(v_blockers, ', ')
      || '. Archive it instead — archiving keeps the history and takes it off the listings.';
    RETURN jsonb_build_object('ok', false, 'deleted', false, 'reason', v_reason, 'counts', v_counts);
  END IF;

  v_audit_started := true;
  INSERT INTO public.admin_audit_log (
    actor_id, action, resource_type, resource_id, metadata
  ) VALUES (
    p_actor_id, 'league.delete', 'leagues', p_league_id::text,
    jsonb_build_object('before', to_jsonb(v_league), 'counts', v_counts)
  );
  v_audit_started := false;
  DELETE FROM public.leagues WHERE id = p_league_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted <> 1 THEN
    RAISE EXCEPTION 'LEAGUE_DELETE_ROWCOUNT_MISMATCH' USING ERRCODE = '40001';
  END IF;
  RETURN jsonb_build_object('ok', true, 'deleted', true, 'counts', v_counts);
EXCEPTION WHEN OTHERS THEN
  IF v_audit_started THEN
    RETURN jsonb_build_object(
      'ok', false, 'deleted', false, 'audit_failed', true, 'trace_id', gen_random_uuid(),
      'message', 'Could not record the audit. Nothing changed.'
    );
  END IF;
  RAISE;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_league_if_unused(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_league_if_unused(uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
