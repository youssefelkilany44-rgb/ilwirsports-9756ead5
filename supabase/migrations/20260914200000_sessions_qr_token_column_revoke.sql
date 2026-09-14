-- ============================================================================
-- SECURITY FIX — sessions.qr_token is readable by every authenticated user
--
-- STATUS: PENDING OWNER APPLY. Proven live before writing this file; see
-- reports/session4/LIVE_FINDINGS.md (F-01).
--
-- FINDING (live-reproduced, not theoretical)
--   Any authenticated account can read the host's session QR token:
--
--     GET /rest/v1/sessions?select=id,qr_token&limit=1
--     Authorization: Bearer <any player's access token>
--     -> 200 [{"id":"b0f07e8f-…","qr_token":"76da72e004eda974a90b7f78"}]
--
--   Also present in `select=*` payloads.
--
-- WHY IT MATTERS
--   `sessions.qr_token` is the possession factor for self check-in.
--   `public.checkin_with_qr_self(_session_id, _token)` (migration
--   20260703153838) grants attendance — and therefore the canonical
--   `attended_at` stamp and +40 XP — to anyone who presents the matching
--   `(session_id, token)` pair inside the check-in window.
--
--   A player who can simply SELECT the token no longer needs to be scanned by
--   the host. The QR-possession requirement collapses into a plain read. This
--   is a stronger forgery path than the host-PATCH concern, because it needs no
--   host role at all.
--
-- ROOT CAUSE
--   20260606122933_… revoked the column:
--       REVOKE SELECT (qr_token) ON public.sessions FROM authenticated, anon;
--   20260702061659_… later granted the table wholesale:
--       GRANT SELECT ON public.sessions TO anon, authenticated;
--   The effective live privilege set leaves qr_token readable (verified by
--   probe on 2026-09-14). Column-level REVOKE must be re-asserted AFTER the
--   table-level GRANT.
--
-- FIX
--   Re-revoke the column. Reads stay available for every column except
--   qr_token. Host/participant flows already use the SECURITY DEFINER RPC
--   `get_session_qr_token(uuid)`, which is authorization-checked and does NOT
--   depend on the caller holding column SELECT.
--
-- ROLLBACK
--   GRANT SELECT (qr_token) ON public.sessions TO authenticated;
-- ============================================================================

-- Re-assert the column-level revoke, ordered after the table-level grants.
REVOKE SELECT (qr_token) ON public.sessions FROM authenticated, anon, PUBLIC;

-- Keep the authorization-checked accessor as the only read path for the token.
-- (Definition reproduced so this migration is self-sufficient if the earlier
-- one is ever squashed; identical semantics to 20260523095859.)
CREATE OR REPLACE FUNCTION public.get_session_qr_token(_session_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _t text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  -- Only the host, an admin, or a participant who is already unlocked may read
  -- the token — the same authority that governs the camera-scan surface.
  IF NOT public.is_session_host(_session_id, auth.uid())
     AND NOT public.is_session_unlocked(_session_id, auth.uid())
     AND NOT public.has_role(auth.uid(), 'admin'::public.app_role)
  THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT qr_token INTO _t FROM public.sessions WHERE id = _session_id;
  RETURN _t;
END $$;

REVOKE ALL ON FUNCTION public.get_session_qr_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_session_qr_token(uuid) TO authenticated;

-- VERIFY (run after apply):
--   -- as any authenticated player:
--   --   GET /rest/v1/sessions?select=id,qr_token   -> expect 42501
--   --   GET /rest/v1/sessions?select=id,title      -> expect 200
--   --   GET /rest/v1/sessions?select=*             -> qr_token key absent
--   -- as the host of the session:
--   --   rpc/get_session_qr_token                     -> expect 200 + token
