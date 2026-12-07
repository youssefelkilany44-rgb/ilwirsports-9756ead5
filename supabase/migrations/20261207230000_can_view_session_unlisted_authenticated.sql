-- 20261207 #3 — unlisted sessions are readable by any signed-in member (owner decision (a), 2026-12-07).
--
-- Bug: a non-host member opening a direct link to an UNLISTED session got
-- "[session-detail] not found" / "This session isn't here". can_view_session
-- (latest body: 20261116231000, spec036 R177) grants read for
-- public/host/participant/invitee/approved-request only — it has no unlisted
-- branch, while the product copy promises "Hidden from feeds. Anyone with
-- link can join." Discovery surfaces stay clean because they filter by
-- visibility='public'; direct-link access is what was missing.
--
-- Owner decision (a): unlisted opens for any SIGNED-IN member with the link.
-- Not signed-out visitors — the anon policy ("sessions read public anon")
-- is unchanged, and the unlisted branch below requires a non-null user.
-- Cancelled unlisted sessions stay hidden, matching the public branch.
--
-- Fix (surgical, forward-only): CREATE OR REPLACE can_view_session with one
-- added branch. Nothing else changes. Joining is governed separately by
-- join_session; this is read access only.
--
-- Owner action: applied through the approved Supabase/Lovable SQL path.
-- This file is intentionally not executed by the application or local tests.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $migration$
DECLARE
  body text;
BEGIN
  body := pg_get_functiondef('public.can_view_session(uuid,uuid)'::regprocedure);

  -- Idempotent no-op: the unlisted branch is already in place.
  IF position('unlisted' IN body) > 0 THEN
    RETURN;
  END IF;

  -- Preflight: the R177 base markers must be present, else the live body has
  -- drifted from what this migration was written against — stop loudly.
  IF position('has_session_invite' IN body) = 0 THEN
    RAISE EXCEPTION 'can_view_session unlisted preflight: invite branch not found';
  END IF;
  IF position('session_access_requests' IN body) = 0 THEN
    RAISE EXCEPTION 'can_view_session unlisted preflight: access-request branch not found';
  END IF;
END
$migration$;

CREATE OR REPLACE FUNCTION public.can_view_session(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = _session_id
      AND (
        (s.visibility = 'public'::public.session_visibility
          AND s.status <> 'cancelled'::public.session_status)
        OR (_user_id IS NOT NULL
          AND s.visibility = 'unlisted'::public.session_visibility
          AND s.status <> 'cancelled'::public.session_status)
        OR s.host_id = _user_id
        OR public.is_session_participant(s.id, _user_id)
        OR public.has_session_invite(s.id, _user_id)
        OR EXISTS (
          SELECT 1 FROM public.session_access_requests sar
          WHERE sar.session_id = s.id
            AND sar.user_id = _user_id
            AND sar.status = 'approved'
        )
      )
  )
$$;

DO $migration$
DECLARE
  body text;
BEGIN
  body := pg_get_functiondef('public.can_view_session(uuid,uuid)'::regprocedure);
  -- Postflight: unlisted branch present and signed-in-gated; R177 grants intact.
  IF position('unlisted' IN body) = 0 THEN
    RAISE EXCEPTION 'can_view_session unlisted postflight: branch missing after replace';
  END IF;
  IF position('_user_id IS NOT NULL' IN body) = 0 THEN
    RAISE EXCEPTION 'can_view_session unlisted postflight: signed-in gate missing';
  END IF;
  IF position('has_session_invite' IN body) = 0
     OR position('session_access_requests' IN body) = 0 THEN
    RAISE EXCEPTION 'can_view_session unlisted postflight: an R177 grant was lost';
  END IF;
END
$migration$;

COMMIT;
