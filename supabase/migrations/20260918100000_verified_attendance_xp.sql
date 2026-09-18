-- =============================================================================
-- 20260918100000_verified_attendance_xp.sql — gate session_attended XP on
-- VERIFIED attendance (P0). Promoted from draft 20260914090000 (reconciled).
-- =============================================================================
--
-- RECONCILIATION with the challenge-authority model (migration 20260918090000):
--   * attended_at IS NOT NULL is trustworthy BECAUSE the write boundary
--     (guard_session_participant_attended_at) admits only the authorized
--     stampers: consume_attendance_challenge (host scan + self via challenge),
--     checkin_with_qr_self (token path, token secrecy via qr_token revoke),
--     and the legacy stamp_verified_attendance_by_host (host + token + unlock).
--   * Host override (markParticipantAttended) flips status with a NULL stamp
--     by construction, so it earns nothing here — and if the same row is
--     later QR-verified, the award fires then (exactly once).
--   * Replay earns zero: consumed challenges return changed=false with no
--     row write; even a redundant stamp is blocked by OLD.attended_at.
--   * Concurrent stamping converges on one UPDATE winner; the loser no-ops.
--   * Existing xp_events rows are untouched (XP truth stays authoritative).
--
-- Forward-only. Apply AFTER 20260918090000_attendance_qr_challenge_authority.
-- ROLLBACK: re-run the CREATE OR REPLACE body from
--   supabase/migrations/20260613170122_85f4a028-575d-4703-b1fb-0bbdff82b810.sql
-- =============================================================================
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
    -- Award once, the first time the canonical QR-backed evidence exists â€”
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
