-- 20261207 #1 — restore stable join_session refusal codes (FR-F04).
--
-- Regression: the rejoin fixes 20261206130000 (#393) and 20261206133000 (#394)
-- rebuilt join_session from the older 20260915100000 base and reverted its
-- FR-F04 refusal codes (20261003106000) to English sentences. Live joins by
-- players missing a phone/category then failed with
--   P0001: Add your number before joining your first session
-- which no client can map — the UI showed "Something went wrong. Nothing
-- changed." instead of the phone/category sheet.
--
-- Fix (surgical, forward-only): rewrite ONLY the refusal message strings in
-- the LIVE join_session body back to the stable codes. The rejoin restamp and
-- the ilwir.join_authorized injection from #394 are untouched. Replaces act
-- on the message text only, so SQL-editor whitespace normalisation of the
-- live body cannot break the anchors.
--
-- Owner action: applied through the approved Supabase/Lovable SQL path.
-- This file is intentionally not executed by the application or local tests.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $migration$
DECLARE
  body text;
BEGIN
  body := pg_get_functiondef('public.join_session(uuid)'::regprocedure);

  -- Idempotent no-op: the codes are already in place, nothing to rewrite.
  IF position('PHONE_REQUIRED' IN body) > 0 THEN
    RETURN;
  END IF;

  -- Preflight: the regression sentences must be present, else the live body
  -- has drifted from what this migration was written against — stop loudly.
  IF position('Add your number before joining your first session' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session refusal-code restore preflight: phone sentence not found';
  END IF;
  IF position('Set your category in your profile to join this session' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session refusal-code restore preflight: category sentence not found';
  END IF;

  -- 1) Phone required before a first session -> PHONE_REQUIRED.
  body := replace(
    body,
    'Add your number before joining your first session',
    'PHONE_REQUIRED'
  );

  -- 2) Player-category restriction -> CATEGORY_RESTRICTED (both phrasings).
  body := replace(
    body,
    'Set your category in your profile to join this session',
    'CATEGORY_RESTRICTED'
  );
  body := replace(
    body,
    'This session has a player restriction',
    'CATEGORY_RESTRICTED'
  );

  -- 3) Host-locked joins -> SESSION_LOCKED.
  body := replace(
    body,
    'Joins are locked for this session',
    'SESSION_LOCKED'
  );

  -- 4) Lifecycle guard -> SESSION_CLOSED (absent in some live bodies; the
  --    replace is then a no-op by design).
  body := replace(
    body,
    'Session is closed or has ended',
    'SESSION_CLOSED'
  );

  -- Post-conditions: codes present, no English refusal left behind.
  IF position('PHONE_REQUIRED' IN body) = 0
     OR position('CATEGORY_RESTRICTED' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session refusal-code restore postflight: a stable code is missing';
  END IF;
  IF position('Add your number before joining' IN body) > 0
     OR position('Set your category in your profile' IN body) > 0
     OR position('This session has a player restriction' IN body) > 0
     OR position('Joins are locked for this session' IN body) > 0
     OR position('Session is closed or has ended' IN body) > 0 THEN
    RAISE EXCEPTION 'join_session refusal-code restore postflight: an English refusal survived';
  END IF;

  EXECUTE body;
END
$migration$;

COMMIT;
