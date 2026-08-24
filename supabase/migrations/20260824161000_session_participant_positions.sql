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

ALTER TABLE public.session_participants
  ADD CONSTRAINT session_participants_position_check
  CHECK (position IN ('GK', 'DEF', 'MID', 'FWD'));

CREATE INDEX IF NOT EXISTS idx_session_participants_position
  ON public.session_participants(session_id, position);
