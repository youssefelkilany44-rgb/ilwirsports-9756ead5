-- ============================================================================
-- ATTENDANCE INTEGRITY — gate `session_attended` XP on VERIFIED attendance
--
-- STATUS: NOT APPLIED. Owner must review + apply. Do not run automatically.
--
-- PURPOSE
--   The project's canonical attendance record is
--     session_participants.status = 'attended'  AND  attended_at IS NOT NULL
--   (src/lib/admin-operations-registry.ts, entry "session_participants.status/
--   attended_at (canonical attendance)"). Only two QR-backed paths produce
--   that pair:
--     * host camera scan         -> src/lib/attendance.functions.ts runScan()
--     * self check-in via token  -> public.checkin_with_qr_self() source='self_qr'
--
--   The emergency host paths intentionally mark attendance WITHOUT the
--   canonical stamp (see src/lib/host-ops.functions.ts):
--     * markParticipantAttended -> attendance_audit_log.source='host_override'
--     * reconcileAttendance     -> attendance_audit_log.source='host_reconcile'
--   They are legitimate recovery controls, but they are host-attested, not
--   QR-verified.
--
--   The previous trigger awarded the same 40 XP `session_attended` event on
--   any status flip to 'attended' (migration 20260613170122), so a host tap
--   produced the identical reward event as a verified QR check-in. That is the
--   masquerade this migration removes. It does NOT change any XP amount and
--   does NOT rewrite history: existing xp_events rows stay authoritative
--   (AGENTS.md — "Existing XP truth stays authoritative").
--
-- ROLLBACK
--   Re-run the CREATE OR REPLACE body from
--   supabase/migrations/20260613170122_85f4a028-575d-4703-b1fb-0bbdff82b810.sql
--
-- VERIFY
--   SELECT pg_get_functiondef('public.xp_on_participant_change'::regproc);
--   -- then: host-override a participant and confirm NO new xp_events row with
--   -- reason='session_attended' appears for that user/session.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.xp_on_participant_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'joined' OR NEW.status = 'attended' THEN
      PERFORM award_xp(NEW.user_id, 20, 'session_joined', 'session', NEW.session_id);
    END IF;
    -- Verified attendance only: the canonical attended_at stamp must exist.
    IF NEW.status = 'attended' AND NEW.attended_at IS NOT NULL THEN
      PERFORM award_xp(
        NEW.user_id, 40, 'session_attended', 'session', NEW.session_id,
        jsonb_build_object('verified', true, 'provenance', 'qr_backed')
      );
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Award once, the first time the canonical QR-backed evidence exists —
    -- whether that arrives with the status flip or as a later attended_at
    -- stamp. A host override (status='attended', attended_at NULL) earns
    -- nothing here; if the row is later verified it earns the award then.
    IF NEW.status = 'attended'
       AND NEW.attended_at IS NOT NULL
       AND (OLD.attended_at IS NULL OR OLD.status <> 'attended') THEN
      PERFORM award_xp(
        NEW.user_id, 40, 'session_attended', 'session', NEW.session_id,
        jsonb_build_object('verified', true, 'provenance', 'qr_backed')
      );
    END IF;
  END IF;
  RETURN NEW;
END $$;

COMMENT ON FUNCTION public.xp_on_participant_change() IS
  'Awards session_joined (20) always, and session_attended (40) ONLY when the row carries the canonical QR-backed attended_at stamp. Host-attested attendance (host_override / host_reconcile) must not earn the verified-attendance reward.';
