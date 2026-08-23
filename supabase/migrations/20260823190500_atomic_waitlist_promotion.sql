-- =============================================================================
-- 20260823190500 — Atomic waitlist promotion RPC
-- =============================================================================
-- Race condition: cancelParticipation / leaveSession promote waitlisters via a
-- JS count-then-update. Two simultaneous cancellations can both observe a free
-- seat and promote TWO waitlisters into ONE seat (capacity overbook).
--
-- promote_next_waitlist_player(p_session_id) closes the race:
--   1. Row-locks the session (FOR UPDATE) so concurrent promotions serialize.
--   2. Recomputes the active count under that lock (sessions has no persisted
--      active_count column — the live count IS the truth, matching join_session).
--   3. Promotes the earliest waitlister (joined_at ASC) to 'joined' only when
--      active < capacity, and returns the promoted user id (NULL otherwise).
--
-- NOTE (deviation from directive): the directive said "increments
-- active_count", but no such column exists on public.sessions anywhere in the
-- migration history — active participants are always computed via COUNT(*)
-- (see join_session in 20260810160000). Inventing a counter column here would
-- fork the source of truth; we lock + recount instead, which gives the same
-- serialized guarantee.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.promote_next_waitlist_player(
  p_session_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_capacity integer;
  v_active integer;
  v_promoted uuid;
BEGIN
  IF p_session_id IS NULL THEN
    RAISE EXCEPTION 'Session id required' USING ERRCODE = '22023';
  END IF;

  -- Serialize all promotion/seat changes for this session.
  SELECT capacity
    INTO v_capacity
  FROM public.sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF v_capacity IS NULL THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT count(*) INTO v_active
  FROM public.session_participants
  WHERE session_id = p_session_id
    AND status = 'joined';

  IF v_active >= v_capacity THEN
    RETURN NULL; -- no free seat; nobody to promote
  END IF;

  -- Earliest waitlister wins. SKIP LOCKED avoids deadlocking against another
  -- worker that already holds this participant row (it will see the updated
  -- status after our session lock releases anyway).
  SELECT sp.user_id INTO v_promoted
  FROM public.session_participants sp
  WHERE sp.session_id = p_session_id
    AND sp.status = 'waitlist'
  ORDER BY sp.joined_at ASC, sp.id ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_promoted IS NULL THEN
    RETURN NULL; -- free seat but empty waitlist
  END IF;

  UPDATE public.session_participants
  SET status = 'joined'
  WHERE session_id = p_session_id
    AND user_id = v_promoted
    AND status = 'waitlist';

  RETURN v_promoted;
END;
$$;

REVOKE ALL ON FUNCTION public.promote_next_waitlist_player(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_next_waitlist_player(uuid) TO authenticated, service_role;
