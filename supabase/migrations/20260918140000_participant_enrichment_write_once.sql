-- =============================================================================
-- 20260918140000_participant_enrichment_write_once.sql — permit the two
-- check-in enrichment columns through the participant guard (§11).
-- =============================================================================
--
-- PROBLEM
--   After a successful self check-in, sessions.functions.ts writes
--   venue_type_at_attended + weather_tone_at_attended through the user-role
--   client inside a bare catch-swallow. guard_session_participant_update
--   rejects any self-write outside (status, rsvp_*, reconfirmed_at) with
--   participant_protected_fields — so the enrichment silently never landed
--   and achievement queries filtering on those columns missed rows.
--
-- FIX (option b: narrow permit, no general weakening)
--   The row OWNER may set exactly these two columns, exactly once each
--   (NULL → value; overwrites and null-outs still rejected). They are
--   write-once context recorded at check-in time — not authority (status,
--   attended_at, payments, moderation stay host/RPC-only), and first-write-
--   wins makes post-hoc tampering impossible. The swallow in app code is
--   removed separately so a future rejection surfaces loudly.
--
-- Forward-only. Re-issues guard_session_participant_update; trigger kept.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_session_participant_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'participant_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  IF public.is_session_host(OLD.session_id, actor)
     OR public.has_role(actor, 'admin'::public.app_role)
  THEN
    RETURN NEW;
  END IF;

  IF OLD.user_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'participant_update_forbidden' USING ERRCODE = '42501';
  END IF;

  -- Moderation, confirmation, attendance and payment links are host-controlled.
  -- The two check-in enrichment columns are owner-writable write-once
  -- (migration 20260918140000): first set wins, later changes rejected.
  IF to_jsonb(NEW) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at', 'venue_type_at_attended', 'weather_tone_at_attended']
     IS DISTINCT FROM
     to_jsonb(OLD) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at', 'venue_type_at_attended', 'weather_tone_at_attended']
  THEN
    RAISE EXCEPTION 'participant_protected_fields' USING ERRCODE = '42501';
  END IF;

  IF NEW.venue_type_at_attended IS DISTINCT FROM OLD.venue_type_at_attended
     AND OLD.venue_type_at_attended IS NOT NULL THEN
    RAISE EXCEPTION 'participant_enrichment_frozen' USING ERRCODE = '42501';
  END IF;
  IF NEW.weather_tone_at_attended IS DISTINCT FROM OLD.weather_tone_at_attended
     AND OLD.weather_tone_at_attended IS NOT NULL THEN
    RAISE EXCEPTION 'participant_enrichment_frozen' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Preserve the canonical guarded rejoin authorization introduced by
    -- 20260915120000_join_session_guarded_rejoin.sql. Only join_session may
    -- authorize left -> joined/waitlist after its eligibility + capacity checks.
    IF OLD.status = 'left'::public.participant_status
       AND NEW.status IN ('joined'::public.participant_status, 'waitlist'::public.participant_status)
       AND OLD.user_id = actor
       AND current_setting('ilwir.join_authorized', true) = OLD.session_id::text || ':' || actor::text
    THEN
      RETURN NEW;
    END IF;

    IF NOT (
      OLD.status IN ('joined'::public.participant_status, 'waitlist'::public.participant_status)
      AND NEW.status = 'left'::public.participant_status
    ) THEN
      RAISE EXCEPTION 'participant_invalid_transition' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_session_participant_update ON public.session_participants;
CREATE TRIGGER guard_session_participant_update
  BEFORE UPDATE ON public.session_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_participant_update();
