-- ============================================================================
-- Flex write-authority hardening (PR15 follow-up, 2026-09-25)
-- ============================================================================
-- STATUS: AUTHORED, NOT APPLIED. Production application is owner-gated.
-- Do NOT apply without the reviewed code rollout (record_flex_scan callers).
--
-- Problem (proven on disposable fixtures, never against production):
-- authenticated clients hold table-level UPDATE on flex_matches with only a
-- participant/organizer row policy plus guard_flex_match_update. That left:
--   1. Direct UPDATE of side_a/b_scanned_at without ever presenting the QR
--      token (the trigger checks side-once-nonnull, not token knowledge).
--   2. Direct churn of qr_token/qr_token_expires_at by side B at any time,
--      including invalidating a LIVE token mid-ceremony.
--   3. accepted -> attended reachable by attendance-row count alone, so a
--      scan-less match could reach the report gate.
--   4. INSERT-time pre-population: the INSERT policy constrains WHO may
--      insert, but nothing constrains the initial status / scan timestamps /
--      token / session linkage a client supplies.
--   5. has_role(x, 'admin') exact checks deny super_admin-only platform
--      staff on flex admin gates, contradicting assertStaff (admin.functions)
--      where admin-allowed implies super_admin-allowed.
--
-- Contract after this migration:
--   * Scan timestamps are written ONLY by record_flex_scan() (token-checked)
--     or service_role. Direct client UPDATE of those columns is revoked.
--   * QR issuance/rotation is a compare-and-swap at the trigger: side B,
--     status stays accepted, and the OLD token is missing/expired. A live
--     token cannot be churned, by app or by direct SQL.
--   * accepted -> attended requires BOTH scan timestamps in NEW.
--   * INSERT starts clean: proposed, no scans, no token, no session link.
--   * Platform-admin gates admit admin OR super_admin (flex scope only).
--     Organizer checks, financial permissions and destructive direct DELETE
--     are intentionally untouched.
--
-- RELEASE GATE (SQL-05): APPLY TOGETHER WITH PR15 CODE PUBLISH. The REVOKE in
-- section 2 removes client UPDATE on side_a/b_scanned_at; the previously
-- deployed client writes those columns directly, so every flex QR scan from
-- old code fails ("permission denied for table flex_matches") until the new
-- code (scanFlexMatchQR -> record_flex_scan) is live. Ship both in the same
-- window with flex scans frozen.
--
-- STD-02: record_flex_scan refuses the issuing side (side B) —
-- 'issuer_cannot_self_scan'. Side A's in-person scan of side B's QR stamps
-- both sides.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- --------------------------------------------------------------------------
-- 1) record_flex_scan: the ONLY client-reachable writer of scan timestamps.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_flex_scan(_match_id uuid, _token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor uuid := auth.uid();
  m public.flex_matches%ROWTYPE;
  side text := NULL;
  already boolean := false;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'flex_scan_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- Serialize with token rotation and other scans before validating the
  -- token/status; a stale snapshot must never authorize a later write.
  SELECT * INTO m FROM public.flex_matches WHERE id = _match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'match_not_found' USING ERRCODE = 'P0001';
  END IF;
  -- A replay after the single proving scan (status already 'attended') is an
  -- idempotent no-op below, not an error.
  IF m.status <> 'accepted'
     AND NOT (m.status = 'attended' AND m.side_a_scanned_at IS NOT NULL) THEN
    RAISE EXCEPTION 'match_not_ready' USING ERRCODE = '42501';
  END IF;
  IF m.qr_token IS NULL OR m.qr_token IS DISTINCT FROM _token::text THEN
    RAISE EXCEPTION 'invalid_qr_token' USING ERRCODE = '42501';
  END IF;
  IF m.qr_token_expires_at IS NULL OR m.qr_token_expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'qr_token_expired' USING ERRCODE = '42501';
  END IF;

  -- Side resolution includes doubles partners; owners win ties deterministically.
  SELECT CASE
           WHEN p.id = m.side_a_player_id OR p.id = m.partner_a_id THEN 'a'
           WHEN p.id = m.side_b_player_id OR p.id = m.partner_b_id THEN 'b'
         END
    INTO side
    FROM public.flex_players p
   WHERE p.user_id = actor
     AND p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)
   ORDER BY CASE WHEN p.id IN (m.side_a_player_id, m.side_b_player_id) THEN 0 ELSE 1 END
   LIMIT 1;

  IF side IS NULL THEN
    RAISE EXCEPTION 'not_participant' USING ERRCODE = '42501';
  END IF;

  -- STD-02: the token issuer can never verify itself. Issuance is side-B-only
  -- (guard_flex_match_update below refuses any non-side-B mint), so side B —
  -- owner or partner — is the issuing side, and a scan from it is a self-scan
  -- (one-tap on the issuer's own device, or a remotely shared link). Only the
  -- OPPOSING side may present the token.
  IF side = 'b' THEN
    RAISE EXCEPTION 'issuer_cannot_self_scan' USING ERRCODE = '42501';
  END IF;

  -- The opposing side scanning the issuer's live QR is the in-person proof for
  -- BOTH sides: the scanner is present, and the issuer is present because the
  -- QR was read from the issuer's device. One real scan stamps both columns.
  IF m.side_a_scanned_at IS NOT NULL THEN
    already := true;
  ELSE
    UPDATE public.flex_matches
       SET side_a_scanned_at = now(),
           side_b_scanned_at = COALESCE(side_b_scanned_at, now())
     WHERE id = _match_id AND side_a_scanned_at IS NULL;
  END IF;

  SELECT * INTO m FROM public.flex_matches WHERE id = _match_id;
  IF m.side_a_scanned_at IS NOT NULL AND m.side_b_scanned_at IS NOT NULL
     AND m.status = 'accepted' THEN
    UPDATE public.flex_matches SET status = 'attended' WHERE id = _match_id;
    SELECT * INTO m FROM public.flex_matches WHERE id = _match_id;
  END IF;

  RETURN jsonb_build_object(
    'side', side,
    'already_scanned', already,
    'side_a_scanned_at', m.side_a_scanned_at,
    'side_b_scanned_at', m.side_b_scanned_at,
    'both_scanned', (m.side_a_scanned_at IS NOT NULL AND m.side_b_scanned_at IS NOT NULL),
    'status', m.status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_flex_scan(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_flex_scan(uuid, uuid) TO authenticated;

-- --------------------------------------------------------------------------
-- 2) Scan timestamps are RPC/service-only from here on.
--
-- PostgreSQL privilege subtlety (same class as the sessions.qr_token
-- saga): a table-level UPDATE grant authorizes EVERY column, and a
-- column-level REVOKE does NOT subtract from it. The only sound shape is
-- table-REVOKE plus an explicit column-GRANT allowlist that OMITS the two
-- scan columns. service_role keeps ALL via its own grant (untouched).
-- --------------------------------------------------------------------------
REVOKE UPDATE ON public.flex_matches FROM anon, authenticated;
GRANT UPDATE (
  id, season_id, division_id,
  side_a_player_id, side_b_player_id, partner_a_id, partner_b_id,
  session_id, scheduled_at, deuce_format, status, cross_division,
  created_at, qr_token, qr_token_expires_at
) ON public.flex_matches TO anon, authenticated;

-- --------------------------------------------------------------------------
-- 3) guard_flex_match_update: QR compare-and-swap + scans-required attend.
--    Also admits super_admin wherever admin was admitted (flex scope only).
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_flex_match_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  is_manager boolean := false;
  is_side_a boolean := false;
  is_side_b boolean := false;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'flex_match_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- Identifiers, ownership and match format are immutable after creation.
  IF to_jsonb(NEW) - ARRAY[
      'status', 'session_id', 'qr_token', 'qr_token_expires_at',
      'side_a_scanned_at', 'side_b_scanned_at'
    ] IS DISTINCT FROM
    to_jsonb(OLD) - ARRAY[
      'status', 'session_id', 'qr_token', 'qr_token_expires_at',
      'side_a_scanned_at', 'side_b_scanned_at'
    ]
  THEN
    RAISE EXCEPTION 'flex_match_protected_fields' USING ERRCODE = '42501';
  END IF;

  -- Verified scans gate EVERY path to attended, managers included: organizer
  -- attendance marks are presence claims, not verification, and the manager
  -- bypass below must not re-open the scan-less flip this migration closes.
  -- (service_role stays fully bypassed above: cron/void/admin-override run
  -- through the service client by design.)
  IF OLD.status = 'accepted' AND NEW.status = 'attended' THEN
    IF NOT (NEW.side_a_scanned_at IS NOT NULL AND NEW.side_b_scanned_at IS NOT NULL) THEN
      RAISE EXCEPTION 'flex_match_attendance_not_proven' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = OLD.season_id
      AND (l.organizer_id = actor
        OR public.has_role(actor, 'admin'::public.app_role)
        OR public.has_role(actor, 'super_admin'::public.app_role))
  ) INTO is_manager;

  -- Staff may finish an already-confirmed dispute, but cannot directly mint
  -- QR credentials, forge scans or jump the match lifecycle. Audited emergency
  -- overrides use the service-role recovery path above.
  IF is_manager THEN
    IF NEW.session_id IS DISTINCT FROM OLD.session_id
       AND OLD.status NOT IN ('proposed', 'accepted') THEN
      RAISE EXCEPTION 'flex_match_session_locked' USING ERRCODE = '42501';
    END IF;
    IF NEW.qr_token IS NOT DISTINCT FROM OLD.qr_token
       AND NEW.qr_token_expires_at IS NOT DISTINCT FROM OLD.qr_token_expires_at
       AND NEW.side_a_scanned_at IS NOT DISTINCT FROM OLD.side_a_scanned_at
       AND NEW.side_b_scanned_at IS NOT DISTINCT FROM OLD.side_b_scanned_at THEN
      IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
      END IF;
      IF OLD.status IN ('reported', 'disputed') AND NEW.status = 'confirmed'
         AND EXISTS (
           SELECT 1 FROM public.flex_match_results r
           WHERE r.match_id = OLD.id AND r.status = 'confirmed'
             AND r.confirmed_by = actor
         ) THEN
        RETURN NEW;
      END IF;
    END IF;
  END IF;

  SELECT
    bool_or(p.user_id = actor AND p.id IN (OLD.side_a_player_id, OLD.partner_a_id)),
    bool_or(p.user_id = actor AND p.id IN (OLD.side_b_player_id, OLD.partner_b_id))
  INTO is_side_a, is_side_b
  FROM public.flex_players p
  WHERE p.id IN (
    OLD.side_a_player_id, OLD.side_b_player_id, OLD.partner_a_id, OLD.partner_b_id
  );

  is_side_a := COALESCE(is_side_a, false);
  is_side_b := COALESCE(is_side_b, false);
  IF NOT (is_side_a OR is_side_b) THEN
    RAISE EXCEPTION 'flex_match_update_forbidden' USING ERRCODE = '42501';
  END IF;

  IF NEW.session_id IS DISTINCT FROM OLD.session_id
    AND OLD.status NOT IN ('proposed', 'accepted')
  THEN
    RAISE EXCEPTION 'flex_match_session_locked' USING ERRCODE = '42501';
  END IF;

  -- QR issuance/rotation is a compare-and-swap: opponent side, status stays
  -- accepted, AND the old token is missing or already expired. A live token
  -- cannot be churned by the app or by direct SQL.
  IF NEW.qr_token IS DISTINCT FROM OLD.qr_token
    OR NEW.qr_token_expires_at IS DISTINCT FROM OLD.qr_token_expires_at
  THEN
    IF NOT is_side_b OR OLD.status <> 'accepted' OR NEW.status <> 'accepted' THEN
      RAISE EXCEPTION 'flex_match_qr_update_forbidden' USING ERRCODE = '42501';
    END IF;
    IF OLD.qr_token IS NOT NULL
       AND OLD.qr_token_expires_at IS NOT NULL
       AND OLD.qr_token_expires_at >= clock_timestamp() THEN
      RAISE EXCEPTION 'flex_match_qr_still_valid' USING ERRCODE = '42501';
    END IF;
    IF NEW.qr_token IS NULL
       OR (OLD.qr_token IS NOT NULL AND NEW.qr_token = OLD.qr_token)
       OR NEW.qr_token !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR NEW.qr_token_expires_at IS NULL
       OR NEW.qr_token_expires_at <= clock_timestamp()
       OR NEW.qr_token_expires_at > clock_timestamp() + interval '25 hours' THEN
      RAISE EXCEPTION 'flex_match_qr_invalid_issuance' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Scan timestamps are RPC-written (see REVOKE above); the trigger keeps the
  -- side-once-nonnull invariant for service_role/manager paths.
  IF NEW.side_a_scanned_at IS DISTINCT FROM OLD.side_a_scanned_at THEN
    IF NOT is_side_a OR OLD.side_a_scanned_at IS NOT NULL OR NEW.side_a_scanned_at IS NULL THEN
      RAISE EXCEPTION 'flex_match_side_a_scan_forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- STD-02: side B (the QR issuer) is stamped by side A's in-person scan of
  -- the issuer's QR, in the same statement that stamps side A. Clients hold no
  -- UPDATE privilege on scan columns, so only record_flex_scan reaches this.
  IF NEW.side_b_scanned_at IS DISTINCT FROM OLD.side_b_scanned_at THEN
    IF NOT (is_side_b
            OR (is_side_a AND OLD.side_a_scanned_at IS NULL AND NEW.side_a_scanned_at IS NOT NULL))
       OR OLD.side_b_scanned_at IS NOT NULL OR NEW.side_b_scanned_at IS NULL THEN
      RAISE EXCEPTION 'flex_match_side_b_scan_forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'proposed' AND NEW.status IN ('accepted', 'void') THEN
      IF NOT is_side_b THEN
        RAISE EXCEPTION 'flex_match_response_requires_opponent' USING ERRCODE = '42501';
      END IF;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'attended' THEN
      -- Verified scans only. Self-attested attendance rows are presence
      -- claims, not verification, and can no longer flip the match.
      IF NOT (NEW.side_a_scanned_at IS NOT NULL AND NEW.side_b_scanned_at IS NOT NULL) THEN
        RAISE EXCEPTION 'flex_match_attendance_not_proven' USING ERRCODE = '42501';
      END IF;
    ELSIF OLD.status = 'attended' AND NEW.status = 'reported' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.flex_match_results r
        WHERE r.match_id = OLD.id AND r.status = 'pending_confirm' AND r.reported_by = actor
      ) THEN
        RAISE EXCEPTION 'flex_match_result_not_proven' USING ERRCODE = '42501';
      END IF;
    ELSIF OLD.status = 'reported' AND NEW.status = 'confirmed' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.flex_match_results r
        WHERE r.match_id = OLD.id AND r.status IN ('confirmed', 'auto_confirmed')
          AND (r.confirmed_by = actor OR r.status = 'auto_confirmed')
      ) THEN
        RAISE EXCEPTION 'flex_match_confirmation_not_proven' USING ERRCODE = '42501';
      END IF;
    ELSIF OLD.status = 'reported' AND NEW.status = 'disputed' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.flex_match_results r
        WHERE r.match_id = OLD.id AND r.status = 'disputed' AND r.reported_by <> actor
      ) THEN
        RAISE EXCEPTION 'flex_match_dispute_not_proven' USING ERRCODE = '42501';
      END IF;
    ELSE
      RAISE EXCEPTION 'flex_match_invalid_transition' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- The target has no flex_matches UPDATE binding. Installing the function
-- alone does not guard direct PostgREST writes. Do not touch the separate
-- anti-grinding INSERT or result/standings/ranking trigger bindings.
DROP TRIGGER IF EXISTS guard_flex_match_update ON public.flex_matches;
CREATE TRIGGER guard_flex_match_update
  BEFORE UPDATE ON public.flex_matches
  FOR EACH ROW EXECUTE FUNCTION public.guard_flex_match_update();

-- --------------------------------------------------------------------------
-- 4) INSERT starts clean: proposed, no scans, no token, no session link.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_flex_match_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM 'proposed'
     OR NEW.side_a_scanned_at IS NOT NULL
     OR NEW.side_b_scanned_at IS NOT NULL
     OR NEW.qr_token IS NOT NULL
     OR NEW.qr_token_expires_at IS NOT NULL
     OR NEW.session_id IS NOT NULL THEN
    RAISE EXCEPTION 'flex_match_insert_protected_state' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_flex_match_insert ON public.flex_matches;
CREATE TRIGGER guard_flex_match_insert
  BEFORE INSERT ON public.flex_matches
  FOR EACH ROW EXECUTE FUNCTION public.guard_flex_match_insert();

REVOKE ALL ON FUNCTION public.guard_flex_match_insert() FROM PUBLIC;

-- --------------------------------------------------------------------------
-- 5) Platform-admin gates admit super_admin (flex scope only).
--    Organizer checks, financial permissions and direct DELETE are untouched.
-- --------------------------------------------------------------------------
-- Target still carries the earlier self-or-organizer policy. Permissive
-- policies compose with OR, so replacing only the newer name leaves a bypass.
DROP POLICY IF EXISTS "flex_match_attendance self or organizer insert"
  ON public.flex_match_attendance;
DROP POLICY IF EXISTS "flex_match_attendance participant or organizer insert"
  ON public.flex_match_attendance;
CREATE POLICY "flex_match_attendance participant or organizer insert"
  ON public.flex_match_attendance FOR INSERT TO authenticated
  WITH CHECK (
    (
      user_id = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.flex_matches m
        WHERE m.id = flex_match_attendance.match_id
          AND (
            EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = m.side_a_player_id AND p.user_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = m.side_b_player_id AND p.user_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = m.partner_a_id  AND p.user_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.flex_players p WHERE p.id = m.partner_b_id  AND p.user_id = auth.uid())
          )
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.flex_matches m
      JOIN public.league_seasons s ON s.id = m.season_id
      JOIN public.leagues l ON l.id = s.league_id
      WHERE m.id = flex_match_attendance.match_id
        AND (l.organizer_id = auth.uid()
          OR public.has_role(auth.uid(), 'admin'::public.app_role)
          OR public.has_role(auth.uid(), 'super_admin'::public.app_role))
    )
  );

DROP POLICY IF EXISTS "flex_match_attendance readable by participants"
  ON public.flex_match_attendance;
CREATE POLICY "flex_match_attendance readable by participants"
  ON public.flex_match_attendance
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.flex_matches m
      JOIN public.league_seasons s ON s.id = m.season_id
      JOIN public.leagues l ON l.id = s.league_id
      WHERE m.id = flex_match_attendance.match_id
        AND (l.organizer_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.flex_players p
                     WHERE p.user_id = auth.uid()
                       AND p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)))
    )
  );

DROP POLICY IF EXISTS "flex_matches side or organizer update" ON public.flex_matches;
CREATE POLICY "flex_matches side or organizer update" ON public.flex_matches
FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.flex_players p
          WHERE p.id = ANY (ARRAY[flex_matches.side_a_player_id, flex_matches.side_b_player_id,
                                  flex_matches.partner_a_id, flex_matches.partner_b_id])
            AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
             WHERE s.id = flex_matches.season_id
               AND (l.organizer_id = auth.uid()
                 OR public.has_role(auth.uid(), 'admin'::public.app_role)
                 OR public.has_role(auth.uid(), 'super_admin'::public.app_role)))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.flex_players p
          WHERE p.id = ANY (ARRAY[flex_matches.side_a_player_id, flex_matches.side_b_player_id,
                                  flex_matches.partner_a_id, flex_matches.partner_b_id])
            AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
             WHERE s.id = flex_matches.season_id
               AND (l.organizer_id = auth.uid()
                 OR public.has_role(auth.uid(), 'admin'::public.app_role)
                 OR public.has_role(auth.uid(), 'super_admin'::public.app_role)))
);

DROP POLICY IF EXISTS "flex_match_results opponent or organizer update" ON public.flex_match_results;
CREATE POLICY "flex_match_results opponent or organizer update"
  ON public.flex_match_results FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.flex_matches m
          JOIN public.flex_players p
            ON p.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id,
                                 m.partner_a_id, m.partner_b_id])
          WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.flex_matches m
             JOIN public.league_seasons s ON s.id = m.season_id
             JOIN public.leagues l ON l.id = s.league_id
             WHERE m.id = flex_match_results.match_id
               AND (l.organizer_id = auth.uid()
                 OR public.has_role(auth.uid(), 'admin'::public.app_role)
                 OR public.has_role(auth.uid(), 'super_admin'::public.app_role)))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.flex_matches m
          JOIN public.flex_players p
            ON p.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id,
                                 m.partner_a_id, m.partner_b_id])
          WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.flex_matches m
             JOIN public.league_seasons s ON s.id = m.season_id
             JOIN public.leagues l ON l.id = s.league_id
             WHERE m.id = flex_match_results.match_id
               AND (l.organizer_id = auth.uid()
                 OR public.has_role(auth.uid(), 'admin'::public.app_role)
                 OR public.has_role(auth.uid(), 'super_admin'::public.app_role)))
);

-- Result lifecycle: same super_admin admission (policy + guard), so the
-- app-level organizerResolveDispute path works for super_admin-only staff.
-- Organizer checks and the pending_confirm/self-action/score-immutability
-- rules are byte-identical to 20260823150500.
CREATE OR REPLACE FUNCTION public.guard_flex_match_result_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  is_manager boolean := false;
  is_participant boolean := false;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'flex_result_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.match_id IS DISTINCT FROM OLD.match_id
     OR NEW.reported_by IS DISTINCT FROM OLD.reported_by
     OR NEW.reported_at IS DISTINCT FROM OLD.reported_at
  THEN
    RAISE EXCEPTION 'flex_result_protected_fields' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.flex_matches m
    JOIN public.league_seasons s ON s.id = m.season_id
    JOIN public.leagues l ON l.id = s.league_id
    WHERE m.id = OLD.match_id
      AND (l.organizer_id = actor
        OR public.has_role(actor, 'admin'::public.app_role)
        OR public.has_role(actor, 'super_admin'::public.app_role))
  ) INTO is_manager;

  IF is_manager THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.flex_matches m
    JOIN public.flex_players p
      ON p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)
    WHERE m.id = OLD.match_id AND p.user_id = actor
  ) INTO is_participant;

  IF NOT is_participant THEN
    RAISE EXCEPTION 'flex_result_update_forbidden' USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending_confirm' THEN
    RAISE EXCEPTION 'flex_result_locked' USING ERRCODE = '42501';
  END IF;
  IF OLD.reported_by = actor THEN
    RAISE EXCEPTION 'flex_result_self_action_forbidden' USING ERRCODE = '42501';
  END IF;

  IF NEW.winner_side IS DISTINCT FROM OLD.winner_side
     OR NEW.sets IS DISTINCT FROM OLD.sets
     OR NEW.match_format IS DISTINCT FROM OLD.match_format
  THEN
    RAISE EXCEPTION 'flex_result_score_immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'confirmed' THEN
    IF NEW.confirmed_by IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'flex_result_confirm_actor_mismatch' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.status = 'disputed' THEN
    IF NEW.confirmed_by IS NOT NULL THEN
      RAISE EXCEPTION 'flex_result_dispute_cannot_confirm' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'flex_result_invalid_transition' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- QR read RPC: super_admin admitted alongside admin (same internal gates).
CREATE OR REPLACE FUNCTION public.get_flex_match_qr_token(_match_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.qr_token
  FROM public.flex_matches m
  WHERE m.id = _match_id
    AND auth.uid() IS NOT NULL
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
      OR EXISTS (
        SELECT 1 FROM public.flex_players p
        WHERE p.user_id = auth.uid()
           AND p.id IN (m.side_b_player_id, m.partner_b_id)
      )
    )
$$;
REVOKE ALL ON FUNCTION public.get_flex_match_qr_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_flex_match_qr_token(uuid) TO authenticated;

-- --------------------------------------------------------------------------
-- MEM-04: Flex entry member-discount snapshot on the server-owned fulfilment
-- binding (mirrors league_teams.discount_pct / discount_source_tier). Written
-- by startFlexEntryCheckout; amount_cents already carries the discounted
-- charge the webhook compares against. Additive; guarded so the file still
-- replays on fixtures without the table.
-- --------------------------------------------------------------------------
DO $$ BEGIN
  IF to_regclass('public.order_entitlements') IS NOT NULL THEN
    ALTER TABLE public.order_entitlements
      ADD COLUMN IF NOT EXISTS discount_pct integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS discount_source_tier text;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'order_entitlements_discount_snapshot_check'
        AND conrelid = 'public.order_entitlements'::regclass
    ) THEN
      ALTER TABLE public.order_entitlements
        ADD CONSTRAINT order_entitlements_discount_snapshot_check CHECK (
          (discount_pct = 0 AND discount_source_tier IS NULL)
          OR (discount_pct = 10 AND discount_source_tier = 'pro')
          OR (discount_pct = 25 AND discount_source_tier = 'elite')
        );
    END IF;
  END IF;
END $$;

COMMIT;
