-- 022 Phase C.3 Task 2 corrective follow-up.
-- Forward-only and not applied to a live database by this task.
SET lock_timeout = '8s';

-- Make preview state part of the locked lifecycle write. The token is checked by
-- the caller, then this function checks the same visible fields after locking
-- both the league and season rows so an intervening edit cannot be overwritten.
DROP FUNCTION IF EXISTS public.manage_league_lifecycle(text, text, uuid, uuid, jsonb, text);
DROP FUNCTION IF EXISTS public.manage_league_lifecycle(text, text, uuid, uuid, jsonb, text, jsonb);
CREATE FUNCTION public.manage_league_lifecycle(
  p_action text,
  p_target_type text,
  p_target_id uuid,
  p_actor_id uuid,
  p_patch jsonb DEFAULT '{}'::jsonb,
  p_reason text DEFAULT NULL,
  p_expected_state jsonb DEFAULT NULL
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
  v_expected_row jsonb;
  v_expected_parent jsonb;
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
    IF p_expected_state IS NOT NULL THEN
      v_expected_row := p_expected_state->'row';
      IF jsonb_typeof(p_expected_state) <> 'object' OR jsonb_typeof(v_expected_row) <> 'object'
         OR NOT (v_expected_row ?& ARRAY['id','name','status','is_hidden','review_status','slug','sport','format','city','region','description','logo_url'])
         OR p_expected_state->'parent' IS DISTINCT FROM 'null'::jsonb
         OR (v_expected_row->>'id') IS DISTINCT FROM v_league.id::text
         OR (v_expected_row->>'name') IS DISTINCT FROM v_league.name
         OR (v_expected_row->>'status') IS DISTINCT FROM v_league.status::text
         OR (v_expected_row->>'is_hidden')::boolean IS DISTINCT FROM v_league.is_hidden
         OR (v_expected_row->>'review_status') IS DISTINCT FROM v_league.review_status::text
         OR (v_expected_row->>'slug') IS DISTINCT FROM v_league.slug
         OR (v_expected_row->>'sport') IS DISTINCT FROM v_league.sport
         OR (v_expected_row->>'format') IS DISTINCT FROM v_league.format
         OR (v_expected_row->>'city') IS DISTINCT FROM v_league.city
         OR (v_expected_row->>'region') IS DISTINCT FROM v_league.region
         OR (v_expected_row->>'description') IS DISTINCT FROM v_league.description
         OR (v_expected_row->>'logo_url') IS DISTINCT FROM v_league.logo_url THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'RECORD_CHANGED_REPREVIEW');
      END IF;
    END IF;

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
    IF p_expected_state IS NOT NULL THEN
      v_expected_row := p_expected_state->'row';
      v_expected_parent := p_expected_state->'parent';
      IF jsonb_typeof(p_expected_state) <> 'object' OR jsonb_typeof(v_expected_row) <> 'object'
         OR jsonb_typeof(v_expected_parent) <> 'object'
         OR NOT (v_expected_row ?& ARRAY['id','league_id','name','status','is_hidden','registration_open','starts_at','ends_at','max_teams','code_of_conduct_md'])
         OR NOT (v_expected_parent ?& ARRAY['id','status','is_hidden','review_status','slug','format'])
         OR (v_expected_row->>'id') IS DISTINCT FROM v_season.id::text
         OR (v_expected_row->>'league_id') IS DISTINCT FROM v_season.league_id::text
         OR (v_expected_row->>'name') IS DISTINCT FROM v_season.name
         OR (v_expected_row->>'status') IS DISTINCT FROM v_season.status::text
         OR (v_expected_row->>'is_hidden')::boolean IS DISTINCT FROM v_season.is_hidden
         OR (v_expected_row->>'registration_open')::boolean IS DISTINCT FROM v_season.registration_open
         OR (v_expected_row->>'starts_at')::timestamptz IS DISTINCT FROM v_season.starts_at
         OR (v_expected_row->>'ends_at')::timestamptz IS DISTINCT FROM v_season.ends_at
         OR (v_expected_row->>'max_teams')::integer IS DISTINCT FROM v_season.max_teams
         OR (v_expected_row->>'code_of_conduct_md') IS DISTINCT FROM v_season.code_of_conduct_md
         OR (v_expected_parent->>'id') IS DISTINCT FROM v_league.id::text
         OR (v_expected_parent->>'status') IS DISTINCT FROM v_league.status::text
         OR (v_expected_parent->>'is_hidden')::boolean IS DISTINCT FROM v_league.is_hidden
         OR (v_expected_parent->>'review_status') IS DISTINCT FROM v_league.review_status::text
         OR (v_expected_parent->>'slug') IS DISTINCT FROM v_league.slug
         OR (p_action = 'season.price.update' AND (v_expected_row->>'entry_fee_cents')::integer IS DISTINCT FROM v_season.entry_fee_cents)
         OR (v_expected_parent->>'format') IS DISTINCT FROM v_league.format THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'RECORD_CHANGED_REPREVIEW');
      END IF;
    END IF;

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
      IF v_league.status::text IN ('archived','draft') OR v_league.is_hidden OR v_season.is_hidden THEN
        RAISE EXCEPTION 'SEASON_REOPEN_BLOCKED_BY_LEAGUE_VISIBILITY' USING ERRCODE = '55000';
      END IF;
      UPDATE public.league_seasons SET status = 'open'::public.league_season_status, registration_open = true
       WHERE id = p_target_id RETURNING to_jsonb(league_seasons) INTO v_after;
    ELSIF p_action = 'season.price.update' THEN
      -- The entry price applies to future payments only. league_teams.amount_cents and
      -- orders.total_cents are snapshots taken at join or checkout; this branch never writes them.
      IF v_season.status::text = 'completed' THEN
        RAISE EXCEPTION 'PRICE_CHANGE_NOT_ALLOWED_FOR_COMPLETED_SEASON' USING ERRCODE = '55000';
      END IF;
      IF jsonb_typeof(coalesce(p_patch, '{}'::jsonb)) <> 'object'
         OR NOT (coalesce(p_patch, '{}'::jsonb) ? 'entry_fee_cents')
         OR jsonb_typeof(p_patch->'entry_fee_cents') <> 'number'
         OR (p_patch->>'entry_fee_cents')::numeric < 0
         OR (p_patch->>'entry_fee_cents')::numeric <> trunc((p_patch->>'entry_fee_cents')::numeric) THEN
        RAISE EXCEPTION 'ENTRY_PRICE_INVALID' USING ERRCODE = '22023';
      END IF;
      FOR v_key IN SELECT jsonb_object_keys(p_patch) LOOP
        IF v_key <> 'entry_fee_cents' THEN RAISE EXCEPTION 'LIFECYCLE_PATCH_FIELD_NOT_ALLOWED' USING ERRCODE = '22023'; END IF;
      END LOOP;
      UPDATE public.league_seasons SET entry_fee_cents = (p_patch->>'entry_fee_cents')::integer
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
REVOKE ALL ON FUNCTION public.manage_league_lifecycle(text, text, uuid, uuid, jsonb, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_league_lifecycle(text, text, uuid, uuid, jsonb, text, jsonb) TO service_role;

-- Count season-owned history from immutable entitlement bindings as well as
-- active child rows. Each entitlement is counted once, not once per order.
-- Honour and history records are counted too: their foreign keys either null
-- (club_honours) or cascade (snapshots, acceptances, rating history), so they
-- must block deletion instead of being silently changed or removed.
CREATE OR REPLACE FUNCTION public.season_delete_counts(p_season_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  WITH paid_entries AS (
    SELECT e.id
      FROM public.order_entitlements e JOIN public.orders o ON o.id=e.order_id
     WHERE (e.competition_season_id=p_season_id
       OR (e.kind='league_entry' AND EXISTS (
         SELECT 1 FROM public.league_teams t WHERE t.id=e.target_id AND t.season_id=p_season_id))
       OR (e.kind='flex_entry' AND e.target_id=p_season_id))
       AND (o.status IN ('paid','refunded') OR EXISTS (
         SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.status IN ('succeeded','refunded')))
  ), pending_entries AS (
    SELECT e.id
      FROM public.order_entitlements e JOIN public.orders o ON o.id=e.order_id
     WHERE (e.competition_season_id=p_season_id
       OR (e.kind='league_entry' AND EXISTS (
         SELECT 1 FROM public.league_teams t WHERE t.id=e.target_id AND t.season_id=p_season_id))
       OR (e.kind='flex_entry' AND e.target_id=p_season_id))
       AND e.state IN ('pending','fulfilled')
       AND NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.status IN ('succeeded','refunded'))
       AND o.status::text NOT IN ('cancelled','canceled','failed','abandoned','paid','refunded')
  ), fixture_counts AS (
    SELECT count(*) FILTER (WHERE f.status::text='played' OR f.home_score IS NOT NULL OR f.away_score IS NOT NULL)::integer AS played,
           count(*) FILTER (WHERE f.status::text IN ('scheduled','postponed') AND f.home_score IS NULL AND f.away_score IS NULL)::integer AS scheduled
      FROM public.league_fixtures f WHERE f.season_id=p_season_id
  ), flex_counts AS (
    SELECT count(*) FILTER (WHERE m.status IN ('attended','reported','confirmed','disputed')
      OR EXISTS (SELECT 1 FROM public.flex_match_results r WHERE r.match_id=m.id))::integer AS played,
      count(*) FILTER (WHERE m.status IN ('proposed','accepted'))::integer AS open
      FROM public.flex_matches m WHERE m.season_id=p_season_id
  )
  SELECT jsonb_build_object(
    'season_count',0,
    'paid_entry_count',(SELECT count(*)::integer FROM paid_entries),
    'pending_entry_count',(SELECT count(*)::integer FROM pending_entries)
      + (SELECT count(*)::integer FROM public.league_teams t WHERE t.season_id=p_season_id
          AND t.status::text='pending_payment' AND t.amount_cents>0
          AND NOT EXISTS (SELECT 1 FROM public.order_entitlements e WHERE e.kind='league_entry' AND e.target_id=t.id)),
    'active_team_entry_count',(SELECT count(*)::integer FROM public.league_teams WHERE season_id=p_season_id AND status::text='confirmed'),
    'active_flex_entry_count',(SELECT count(*)::integer FROM public.flex_players WHERE season_id=p_season_id AND status::text='active'),
    'played_fixture_count',(SELECT played FROM fixture_counts),
    'scheduled_fixture_count',(SELECT scheduled FROM fixture_counts),
    'played_flex_match_count',(SELECT played FROM flex_counts),
    'open_flex_match_count',(SELECT open FROM flex_counts),
    'honour_record_count',(SELECT count(*)::integer FROM public.club_honours h WHERE h.season_id=p_season_id),
    'history_record_count',(SELECT count(*)::integer FROM public.league_standings_snapshot x WHERE x.season_id=p_season_id)
      +(SELECT count(*)::integer FROM public.league_conduct_acceptances a WHERE a.season_id=p_season_id)
      +(SELECT count(*)::integer FROM public.flex_rating_history r WHERE r.season_id=p_season_id)
  );
$$;
REVOKE ALL ON FUNCTION public.season_delete_counts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.season_delete_counts(uuid) TO service_role;

-- Lock parent and child rows before counting. A season row FOR UPDATE also
-- serializes new FK-backed registrations, checkouts, fixtures, and matches.
CREATE OR REPLACE FUNCTION public.delete_season_if_unused(
  p_season_id uuid,
  p_actor_id uuid,
  p_expected_state jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_season public.league_seasons%ROWTYPE;
  v_league public.leagues%ROWTYPE;
  v_counts jsonb;
  v_paid integer;
  v_pending integer;
  v_active_teams integer;
  v_active_flex integer;
  v_played_fixtures integer;
  v_scheduled integer;
  v_played_flex integer;
  v_open_flex integer;
  v_honours integer;
  v_history integer;
  v_blockers text[] := ARRAY[]::text[];
  v_deleted integer;
  v_audit_started boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'ADMIN_ACTOR_REQUIRED' USING ERRCODE='22023';
  END IF;
  SELECT league_id INTO v_season.league_id FROM public.league_seasons WHERE id=p_season_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'deleted',false,'reason','This season could not be found.'); END IF;
  SELECT * INTO v_league FROM public.leagues WHERE id=v_season.league_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'deleted',false,'reason','This season could not be found.'); END IF;
  SELECT * INTO v_season FROM public.league_seasons WHERE id=p_season_id AND league_id=v_league.id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'deleted',false,'reason','This season could not be found.'); END IF;
  IF p_expected_state IS NOT NULL AND (
      jsonb_typeof(p_expected_state->'row') <> 'object'
      OR jsonb_typeof(p_expected_state->'parent') <> 'object'
      OR (p_expected_state->'row'->>'id') IS DISTINCT FROM v_season.id::text
      OR (p_expected_state->'row'->>'league_id') IS DISTINCT FROM v_season.league_id::text
      OR (p_expected_state->'row'->>'name') IS DISTINCT FROM v_season.name
      OR (p_expected_state->'row'->>'status') IS DISTINCT FROM v_season.status::text
      OR (p_expected_state->'row'->>'is_hidden')::boolean IS DISTINCT FROM v_season.is_hidden
      OR (p_expected_state->'row'->>'registration_open')::boolean IS DISTINCT FROM v_season.registration_open
      OR (p_expected_state->'row'->>'starts_at')::timestamptz IS DISTINCT FROM v_season.starts_at
      OR (p_expected_state->'row'->>'ends_at')::timestamptz IS DISTINCT FROM v_season.ends_at
      OR (p_expected_state->'row'->>'max_teams')::integer IS DISTINCT FROM v_season.max_teams
      OR (p_expected_state->'row'->>'code_of_conduct_md') IS DISTINCT FROM v_season.code_of_conduct_md
      OR (p_expected_state->'parent'->>'id') IS DISTINCT FROM v_league.id::text
      OR (p_expected_state->'parent'->>'status') IS DISTINCT FROM v_league.status::text
      OR (p_expected_state->'parent'->>'is_hidden')::boolean IS DISTINCT FROM v_league.is_hidden
      OR (p_expected_state->'parent'->>'review_status') IS DISTINCT FROM v_league.review_status::text
      OR (p_expected_state->'parent'->>'slug') IS DISTINCT FROM v_league.slug
      OR (p_expected_state->'parent'->>'format') IS DISTINCT FROM v_league.format
    ) THEN
    RETURN jsonb_build_object('ok',false,'deleted',false,'reason','RECORD_CHANGED_REPREVIEW');
  END IF;

  PERFORM 1 FROM public.league_teams t WHERE t.season_id=p_season_id ORDER BY t.id FOR UPDATE;
  PERFORM 1 FROM public.flex_players fp WHERE fp.season_id=p_season_id ORDER BY fp.id FOR UPDATE;
  PERFORM 1 FROM public.league_fixtures f WHERE f.season_id=p_season_id ORDER BY f.id FOR UPDATE;
  PERFORM 1 FROM public.flex_matches m WHERE m.season_id=p_season_id ORDER BY m.id FOR UPDATE;
  PERFORM 1 FROM public.flex_match_results r JOIN public.flex_matches m ON m.id=r.match_id
   WHERE m.season_id=p_season_id ORDER BY r.id FOR UPDATE OF r;
  PERFORM 1 FROM public.order_entitlements e WHERE e.competition_season_id=p_season_id
      OR (e.kind='league_entry' AND EXISTS (SELECT 1 FROM public.league_teams t WHERE t.id=e.target_id AND t.season_id=p_season_id))
      OR (e.kind='flex_entry' AND e.target_id=p_season_id) ORDER BY e.id FOR UPDATE;
  PERFORM 1 FROM public.orders o WHERE EXISTS (SELECT 1 FROM public.order_entitlements e WHERE e.order_id=o.id
      AND (e.competition_season_id=p_season_id
        OR (e.kind='league_entry' AND EXISTS (SELECT 1 FROM public.league_teams t WHERE t.id=e.target_id AND t.season_id=p_season_id))
        OR (e.kind='flex_entry' AND e.target_id=p_season_id))) ORDER BY o.id FOR UPDATE;
  PERFORM 1 FROM public.payments p JOIN public.orders o ON o.id=p.order_id WHERE EXISTS (
      SELECT 1 FROM public.order_entitlements e WHERE e.order_id=o.id AND (e.competition_season_id=p_season_id
        OR (e.kind='league_entry' AND EXISTS (SELECT 1 FROM public.league_teams t WHERE t.id=e.target_id AND t.season_id=p_season_id))
        OR (e.kind='flex_entry' AND e.target_id=p_season_id))) ORDER BY p.id FOR UPDATE OF p;

  v_counts := public.season_delete_counts(p_season_id);
  v_paid := coalesce((v_counts->>'paid_entry_count')::integer,0);
  v_pending := coalesce((v_counts->>'pending_entry_count')::integer,0);
  v_active_teams := coalesce((v_counts->>'active_team_entry_count')::integer,0);
  v_active_flex := coalesce((v_counts->>'active_flex_entry_count')::integer,0);
  v_played_fixtures := coalesce((v_counts->>'played_fixture_count')::integer,0);
  v_scheduled := coalesce((v_counts->>'scheduled_fixture_count')::integer,0);
  v_played_flex := coalesce((v_counts->>'played_flex_match_count')::integer,0);
  v_open_flex := coalesce((v_counts->>'open_flex_match_count')::integer,0);
  v_honours := coalesce((v_counts->>'honour_record_count')::integer,0);
  v_history := coalesce((v_counts->>'history_record_count')::integer,0);
  IF v_paid>0 THEN v_blockers:=array_append(v_blockers,v_paid||CASE WHEN v_paid=1 THEN ' paid entry' ELSE ' paid entries' END); END IF;
  IF v_pending>0 THEN v_blockers:=array_append(v_blockers,v_pending||CASE WHEN v_pending=1 THEN ' pending checkout' ELSE ' pending checkouts' END); END IF;
  IF v_active_teams>0 THEN v_blockers:=array_append(v_blockers,v_active_teams||CASE WHEN v_active_teams=1 THEN ' confirmed team entry' ELSE ' confirmed team entries' END); END IF;
  IF v_active_flex>0 THEN v_blockers:=array_append(v_blockers,v_active_flex||CASE WHEN v_active_flex=1 THEN ' active Flex entry' ELSE ' active Flex entries' END); END IF;
  IF v_played_fixtures>0 THEN v_blockers:=array_append(v_blockers,v_played_fixtures||CASE WHEN v_played_fixtures=1 THEN ' played fixture' ELSE ' played fixtures' END); END IF;
  IF v_scheduled>0 THEN v_blockers:=array_append(v_blockers,v_scheduled||CASE WHEN v_scheduled=1 THEN ' scheduled fixture' ELSE ' scheduled fixtures' END); END IF;
  IF v_played_flex>0 THEN v_blockers:=array_append(v_blockers,v_played_flex||CASE WHEN v_played_flex=1 THEN ' played Flex match' ELSE ' played Flex matches' END); END IF;
  IF v_open_flex>0 THEN v_blockers:=array_append(v_blockers,v_open_flex||CASE WHEN v_open_flex=1 THEN ' open Flex match' ELSE ' open Flex matches' END); END IF;
  IF v_honours>0 THEN v_blockers:=array_append(v_blockers,v_honours||CASE WHEN v_honours=1 THEN ' club honour record' ELSE ' club honour records' END); END IF;
  IF v_history>0 THEN v_blockers:=array_append(v_blockers,v_history||CASE WHEN v_history=1 THEN ' history record' ELSE ' history records' END); END IF;
  IF cardinality(v_blockers)>0 THEN
    RETURN jsonb_build_object('ok',false,'deleted',false,'reason',
      'This season cannot be deleted because it has '||array_to_string(v_blockers,', ')
      ||'. Archive it instead — archiving keeps the history and takes it off the listings.','counts',v_counts);
  END IF;

  v_audit_started:=true;
  INSERT INTO public.admin_audit_log(actor_id,action,resource_type,resource_id,metadata)
    VALUES(p_actor_id,'season.delete','league_seasons',p_season_id::text,
      jsonb_build_object('before',to_jsonb(v_season),'league_id',v_league.id,'counts',v_counts));
  v_audit_started:=false;
  DELETE FROM public.league_seasons WHERE id=p_season_id;
  GET DIAGNOSTICS v_deleted=ROW_COUNT;
  IF v_deleted<>1 THEN RAISE EXCEPTION 'SEASON_DELETE_ROWCOUNT_MISMATCH' USING ERRCODE='40001'; END IF;
  RETURN jsonb_build_object('ok',true,'deleted',true,'counts',v_counts);
EXCEPTION WHEN OTHERS THEN
  IF v_audit_started THEN
    RETURN jsonb_build_object('ok',false,'deleted',false,'audit_failed',true,'trace_id',gen_random_uuid(),
      'message','Could not record the audit. Nothing changed.');
  END IF;
  RAISE;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_season_if_unused(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_season_if_unused(uuid, uuid, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
