-- =============================================================================
-- 20260824161000 — session_participants.position + RLS-safe balancer read RPC
-- =============================================================================
-- Adds an optional per-session position tag to every participant so the pickup
-- auto-balancer can split squads by GK/DEF/MID/FWD. NULL = "no preference" —
-- untagged players are still balanced (by rating only) and never break the call.
--
-- The column is a free-form text with a CHECK on the four football/futsal
-- positions; other sports simply leave it NULL.
-- =============================================================================

ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS position text;

ALTER TABLE public.session_participants
  DROP CONSTRAINT IF EXISTS session_participants_position_check;

-- Sanitise BEFORE constraining. If an earlier partial run already created the
-- column, rows may hold values outside the four canonical positions (case
-- variants, whitespace, or free text). ADD CONSTRAINT validates existing rows,
-- so a single stray value would abort the whole migration.
--
-- Recoverable values are normalised; anything else becomes NULL, which the
-- column already defines as "no preference" and the balancer already handles.
UPDATE public.session_participants
   SET position = upper(btrim(position))
 WHERE position IS NOT NULL
   AND position <> upper(btrim(position));

UPDATE public.session_participants
   SET position = NULL
 WHERE position IS NOT NULL
   AND position NOT IN ('GK', 'DEF', 'MID', 'FWD');

-- NULL stays legal: `NULL IN (...)` yields NULL, and a CHECK passes on NULL.
ALTER TABLE public.session_participants
  ADD CONSTRAINT session_participants_position_check
  CHECK (position IN ('GK', 'DEF', 'MID', 'FWD'));

CREATE INDEX IF NOT EXISTS idx_session_participants_position
  ON public.session_participants(session_id, position);
