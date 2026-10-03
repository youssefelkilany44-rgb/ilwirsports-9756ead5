-- Spec 015 T062 / FR-F04 — stable, user-safe error codes from join_session.
--
-- The RPC already enforced every one of these conditions; it raised them as
-- English sentences (e.g. 'Add your number before joining your first session'),
-- which forced every client to string-match UI copy to decide what to show.
-- FR-F04 turns the SAME checks into machine-readable codes so the app maps a
-- code to a translation instead of scraping English text. The checks, their
-- order, the row lock, the capacity math and the waitlist outcome are unchanged.
--
-- Method mirrors 20260926100000_session_join_lifecycle.sql: read the live
-- definition, verify the expected anchor phrases, and rewrite ONLY the RAISE
-- EXCEPTION lines. A compacted (SQL-editor-normalised) live body is expected —
-- the anchors below were read from the live database, not from a file.
--
-- Lifecycle guard: ILWIR_JOIN_LIFECYCLE_GUARD_V1 already raises
-- 'Session is closed or has ended'. Its message is replaced with the stable
-- code SESSION_CLOSED (same exception point, same ERRCODE class).

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $migration$
DECLARE
  body text;
  anchor text;
BEGIN
  body := pg_get_functiondef('public.join_session(uuid)'::regprocedure);

  IF position('ILWIR_JOIN_LIFECYCLE_GUARD_V1' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session codes preflight: lifecycle guard missing';
  END IF;
  -- Idempotent no-op: the codes are already in place, nothing to rewrite.
  IF position('SESSION_CLOSED' IN body) > 0 THEN
    RETURN;
  END IF;

  -- 1) Lifecycle guard message -> SESSION_CLOSED.
  body := replace(
    body,
    $q$RAISE EXCEPTION 'Session is closed or has ended' USING ERRCODE = 'P0001';$q$,
    $q$RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'P0001';$q$
  );

  -- 2) Host-locked joins -> SESSION_LOCKED.
  --    Live (compacted) form: IF COALESCE(_joins_locked,false) AND _uid<>_host
  --    THEN RAISE EXCEPTION 'Joins are locked for this session' ...
  anchor := $q$RAISE EXCEPTION 'Joins are locked for this session' USING ERRCODE='P0001';$q$;
  IF position(anchor IN body) = 0 THEN
    RAISE EXCEPTION 'join_session codes preflight: joins-locked anchor not found';
  END IF;
  body := replace(body, anchor, $q$RAISE EXCEPTION 'SESSION_LOCKED' USING ERRCODE='P0001';$q$);

  -- 3) Phone required before a first session -> PHONE_REQUIRED.
  anchor := $q$RAISE EXCEPTION 'Add your number before joining your first session' USING ERRCODE='P0001';$q$;
  IF position(anchor IN body) = 0 THEN
    RAISE EXCEPTION 'join_session codes preflight: phone anchor not found';
  END IF;
  body := replace(body, anchor, $q$RAISE EXCEPTION 'PHONE_REQUIRED' USING ERRCODE='P0001';$q$);

  -- 4) Player-category restriction -> CATEGORY_RESTRICTED.
  --    Both the 'set your category' and the 'player restriction' refusal describe
  --    the same requirement; both become the one stable code so the client shows
  --    the actionable copy either way.
  anchor := $q$RAISE EXCEPTION 'Set your category in your profile to join this session' USING ERRCODE='P0001';$q$;
  IF position(anchor IN body) = 0 THEN
    RAISE EXCEPTION 'join_session codes preflight: category-set anchor not found';
  END IF;
  body := replace(body, anchor, $q$RAISE EXCEPTION 'CATEGORY_RESTRICTED' USING ERRCODE='P0001';$q$);
  anchor := $q$RAISE EXCEPTION 'This session has a player restriction' USING ERRCODE='P0001';$q$;
  IF position(anchor IN body) = 0 THEN
    RAISE EXCEPTION 'join_session codes preflight: category-restricted anchor not found';
  END IF;
  body := replace(body, anchor, $q$RAISE EXCEPTION 'CATEGORY_RESTRICTED' USING ERRCODE='P0001';$q$);

  -- Post-conditions: every code present, no English join refusal left behind.
  IF position('SESSION_CLOSED' IN body) = 0
     OR position('SESSION_LOCKED' IN body) = 0
     OR position('PHONE_REQUIRED' IN body) = 0
     OR position('CATEGORY_RESTRICTED' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session codes postflight: a stable code is missing';
  END IF;
  IF position('Add your number before joining' IN body) > 0
     OR position('Joins are locked for this session' IN body) > 0
     OR position('Session is closed or has ended' IN body) > 0 THEN
    RAISE EXCEPTION 'join_session codes postflight: an English refusal survived';
  END IF;

  EXECUTE body;
END
$migration$;

-- SESSION_FULL_WAITLISTED is deliberately NOT raised anywhere: a full session
-- is a SUCCESSFUL join that returns 'waitlist' (unchanged), not an error. The
-- client maps that returned status to its own copy.

-- ============================================================================
-- PART 2 (T072 / FR-H01) — qualifier_rules: the season-end qualifier policy.
--
-- One row per league season records how many top teams per division qualify for
-- the season-end tournament and in what format. Absence of a row means the
-- default (top 8, single elimination) — closeFlexSeason reads it with COALESCE,
-- so no season is ever blocked by a missing rule.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.qualifier_rules (
  season_id  uuid PRIMARY KEY REFERENCES public.league_seasons(id) ON DELETE CASCADE,
  top_n      integer NOT NULL DEFAULT 8 CHECK (top_n BETWEEN 1 AND 64),
  format     text NOT NULL DEFAULT 'single_elimination'
             CHECK (format IN ('single_elimination')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.qualifier_rules IS
  'Spec 015 T072 — how many top teams per division qualify for the season-end '
  'tournament, and in what format. One row per season; absence means the default '
  '(top 8, single elimination).';

ALTER TABLE public.qualifier_rules ENABLE ROW LEVEL SECURITY;

-- Read: any signed-in user (the season page shows the qualifier cut).
DROP POLICY IF EXISTS "qualifier_rules readable by signed in" ON public.qualifier_rules;
CREATE POLICY "qualifier_rules readable by signed in"
  ON public.qualifier_rules FOR SELECT TO authenticated USING (true);

-- Write: the season's league organizer or an admin (mirrors league_seasons).
DROP POLICY IF EXISTS "qualifier_rules organizer manages" ON public.qualifier_rules;
CREATE POLICY "qualifier_rules organizer manages"
  ON public.qualifier_rules FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.league_seasons s
      JOIN public.leagues l ON l.id = s.league_id
     WHERE s.id = season_id
       AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.league_seasons s
      JOIN public.leagues l ON l.id = s.league_id
     WHERE s.id = season_id
       AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  ));

REVOKE ALL ON public.qualifier_rules FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.qualifier_rules TO authenticated;
GRANT ALL ON public.qualifier_rules TO service_role;

DROP TRIGGER IF EXISTS trg_qualifier_rules_touch ON public.qualifier_rules;
CREATE TRIGGER trg_qualifier_rules_touch
  BEFORE UPDATE ON public.qualifier_rules
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ============================================================================
-- PART 3 (T074 / FR-H05) — expire_stale_pending_registrations().
--
-- A paid registration that never completes payment must not strand in
-- pending_payment forever. This sweep expires rows older than 60 minutes.
--
-- The three registration surfaces use different status domains, so the terminal
-- status written is the one each CHECK/enum actually permits:
--   club_memberships         CHECK allows 'expired'          -> 'expired'
--   tournament_registrations enum has NO 'expired'/'cancelled' -> 'withdrawn'
--   league_teams             enum has NO 'expired'/'cancelled' -> 'withdrawn'
--
-- AUTHORITY: SECURITY DEFINER, pinned empty search_path, executable by
-- service_role ONLY (never anon/authenticated). It is a system actor.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.expire_stale_pending_registrations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_n     integer;
  v_total integer := 0;
BEGIN
  UPDATE public.club_memberships
     SET status = 'expired'
   WHERE status = 'pending_payment'
     AND created_at < now() - interval '60 minutes';
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  UPDATE public.tournament_registrations
     SET status = 'withdrawn'
   WHERE status = 'pending_payment'
     AND created_at < now() - interval '60 minutes';
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  UPDATE public.league_teams
     SET status = 'withdrawn'
   WHERE status = 'pending_payment'
     AND created_at < now() - interval '60 minutes';
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  RETURN v_total;
END;
$$;

COMMENT ON FUNCTION public.expire_stale_pending_registrations() IS
  'Spec 015 T074 — expires registrations stuck in pending_payment for more than '
  '60 minutes. Uses each table''s permitted terminal status (expired / withdrawn). '
  'service_role only.';

REVOKE ALL ON FUNCTION public.expire_stale_pending_registrations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_pending_registrations() TO service_role;

-- Schedule every 15 minutes. Unschedule any same-named job first; guarded on
-- pg_cron being present so the file is safe where it is not.
DO $$
DECLARE _jobid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'expire-stale-pending-registrations';
    IF _jobid IS NOT NULL THEN
      PERFORM cron.unschedule(_jobid);
    END IF;
    PERFORM cron.schedule(
      'expire-stale-pending-registrations',
      '*/15 * * * *',
      $c$SELECT public.expire_stale_pending_registrations();$c$
    );
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- ============================================================================
-- POST-APPLY VERIFICATION (each SHOULD hold):
--   join_session on a cancelled/ended session   -> raises SESSION_CLOSED
--   join_session when joins_locked (non-host)    -> raises SESSION_LOCKED
--   join_session with no phone (first session)   -> raises PHONE_REQUIRED
--   join_session with no/other category          -> raises CATEGORY_RESTRICTED
--   join_session on an open session              -> returns 'joined' | 'waitlist'
--   anon SELECT on public.qualifier_rules        -> 0 rows / denied
--   public.expire_stale_pending_registrations()  -> service_role only
--   a pending_payment row older than 60 min      -> expired/withdrawn; newer untouched
-- ============================================================================
