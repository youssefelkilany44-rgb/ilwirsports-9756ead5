-- ============================================================
-- Part 5F: Arena finalize audit history.
-- One durable actor-history row per real finalization transition.
-- No-op on repeat calls; no duplicate rows.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.session_arena_finalization_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  action text NOT NULL DEFAULT 'finalize' CHECK (action IN ('finalize')),
  final_game_number integer,
  final_left_label text,
  final_right_label text,
  final_left_score integer,
  final_right_score integer,
  source text NOT NULL DEFAULT 'sessions/$sessionId/arena',
  finalized_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS session_arena_finalization_audit_session_uidx
  ON public.session_arena_finalization_audit (session_id);
CREATE INDEX IF NOT EXISTS session_arena_finalization_audit_created_idx
  ON public.session_arena_finalization_audit (created_at DESC);

GRANT SELECT ON public.session_arena_finalization_audit TO authenticated;
GRANT ALL   ON public.session_arena_finalization_audit TO service_role;

ALTER TABLE public.session_arena_finalization_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arena_finalize_audit read host or staff"
  ON public.session_arena_finalization_audit;
CREATE POLICY "arena_finalize_audit read host or staff"
  ON public.session_arena_finalization_audit
  FOR SELECT
  TO authenticated
  USING (
    public.is_session_host(session_id, auth.uid())
    OR public.is_staff(auth.uid())
  );

-- ============================================================
-- Atomic finalization RPC.
-- Host-only. Locks session_match_state, flips finalized_at once,
-- inserts one audit row, or returns noop.
-- ============================================================
CREATE OR REPLACE FUNCTION public.arena_finalize_atomic(_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
  _prev_finalized timestamptz;
  _now timestamptz := now();
  _game_number int;
  _left_label text;
  _right_label text;
  _left_score int;
  _right_score int;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can finalize the arena'; END IF;

  SELECT finalized_at, game_number, left_label, right_label, left_score, right_score
    INTO _prev_finalized, _game_number, _left_label, _right_label, _left_score, _right_score
    FROM public.session_match_state
    WHERE session_id = _session_id
    FOR UPDATE;

  -- No session_match_state row yet → nothing to finalize; safe ack.
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'noop', true, 'reason', 'no_match_state');
  END IF;

  -- Already finalized → no-op, no audit row.
  IF _prev_finalized IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true, 'noop', true,
      'finalized_at', _prev_finalized
    );
  END IF;

  UPDATE public.session_match_state
    SET finalized_at = _now, updated_by = _uid
    WHERE session_id = _session_id;

  INSERT INTO public.session_arena_finalization_audit(
    session_id, actor_id, action,
    final_game_number, final_left_label, final_right_label,
    final_left_score, final_right_score,
    source, finalized_at
  ) VALUES (
    _session_id, _uid, 'finalize',
    _game_number, _left_label, _right_label,
    _left_score, _right_score,
    'sessions/' || _session_id::text || '/arena', _now
  );

  RETURN jsonb_build_object('ok', true, 'noop', false, 'finalized_at', _now);
END $function$;

REVOKE EXECUTE ON FUNCTION public.arena_finalize_atomic(uuid) FROM PUBLIC, anon, service_role;
GRANT  EXECUTE ON FUNCTION public.arena_finalize_atomic(uuid) TO authenticated;