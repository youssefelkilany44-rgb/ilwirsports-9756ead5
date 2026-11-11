-- Spec036 A63 (11 Nov): authenticated review +10 XP for nonjoined and joined players.
-- Public review with nonparticipant identity is unverified / pending moderation.
-- Existing hard-stop remains: a review MUST NOT become venue attendance or 40 XP.
-- No QR stamp, attendance_proofs, session_participants or claim table mutations.
-- This new forward-only migration does not apply 20261109110000 guest-claim changes.
-- Before apply: verify can_view_session(uuid,uuid) and xp_events_dedupe_idx.
-- RLS remains unchanged; service-role only on apply_review_attendance().
-- Low-lock deployment: check idle-in-tx and apply in a transaction with 8s lock timeout.
SET lock_timeout = '8s';
CREATE OR REPLACE FUNCTION public.submit_session_review(
  _session_id uuid,
  _stars integer,
  _tags text[],
  _review_text text,
  _consent_public boolean,
  _allow_unverified_member boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reviewer uuid := auth.uid();
  v_host uuid;
  v_end_at timestamptz;
  v_session_status text;
  v_visibility text;
  v_review_id uuid;
  v_text text := COALESCE(_review_text, '');
  v_tags text[] := COALESCE(_tags, ARRAY[]::text[]);
  v_verified boolean := false;
  v_kind text := 'verified';
  v_status text := 'visible';
BEGIN
  IF v_reviewer IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;
  IF _stars IS NULL OR _stars < 1 OR _stars > 5 THEN
    RAISE EXCEPTION 'invalid_review_stars' USING ERRCODE = '22023';
  END IF;
  IF NOT public.session_review_tags_are_safe(v_tags) THEN
    RAISE EXCEPTION 'review_tag_not_allowed' USING ERRCODE = '22023';
  END IF;
  IF NOT public.session_review_text_is_safe(v_text) THEN
    RAISE EXCEPTION 'review_text_not_allowed' USING ERRCODE = '22023';
  END IF;

  SELECT s.host_id, s.end_at, s.status::text, s.visibility::text
    INTO v_host, v_end_at, v_session_status, v_visibility
    FROM public.sessions AS s
   WHERE s.id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_session_status = 'cancelled' THEN
    RAISE EXCEPTION 'session_cancelled' USING ERRCODE = '22023';
  END IF;
  IF v_visibility IS DISTINCT FROM 'public' AND NOT public.can_view_session(_session_id, v_reviewer) THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = '42501';
  END IF;
  IF v_host = v_reviewer THEN
    RAISE EXCEPTION 'host_cannot_review_own_session' USING ERRCODE = '42501';
  END IF;
  IF v_end_at IS NULL OR v_end_at > now() OR now() > v_end_at + interval '14 days' THEN
    RAISE EXCEPTION 'review_window_closed' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.session_participants AS sp
     WHERE sp.session_id = _session_id
       AND sp.user_id = v_reviewer
       AND sp.status::text = 'attended'
       AND sp.attended_at IS NOT NULL
  ) INTO v_verified;

  IF NOT v_verified THEN
    IF NOT COALESCE(_allow_unverified_member, false) THEN
      RAISE EXCEPTION 'qr_verified_attendance_required' USING ERRCODE = '42501';
    END IF;
    -- Public nonparticipants may leave unverified, moderated feedback.
    v_kind := 'member';
    -- Unverified member reviews wait for staff before they are public.
    v_status := 'pending';
  ELSE
    v_kind := 'verified';
    v_status := 'visible';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('review:' || _session_id::text || ':' || v_reviewer::text));
  IF EXISTS (SELECT 1 FROM public.session_reviews WHERE session_id = _session_id AND reviewer_id = v_reviewer) THEN
    RAISE EXCEPTION 'already_reviewed' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.session_reviews (
    session_id, reviewer_id, host_id, stars, tags, review_text, consent_public,
    reviewer_kind, verified_attendance, status
  ) VALUES (
    _session_id, v_reviewer, v_host, _stars, v_tags, v_text, COALESCE(_consent_public, false),
    v_kind, v_verified, v_status
  )
  RETURNING id INTO v_review_id;
  RETURN v_review_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.xp_on_session_review_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  -- Guest rows have no owner. An UPDATE may award only after the secure claim links ownership.
  IF NEW.reviewer_id IS NOT NULL AND NEW.reviewer_kind IN ('member', 'verified')
     AND NEW.status IN ('pending', 'visible')
     AND EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = NEW.session_id
       AND s.host_id <> NEW.reviewer_id AND s.status::text <> 'cancelled'
       AND s.end_at <= now() AND now() <= s.end_at + interval '14 days') THEN
    -- Existing award_xp uses ON CONFLICT DO NOTHING and xp_events_dedupe_idx.
    PERFORM public.award_xp(NEW.reviewer_id, 10, 'review_submitted'::public.xp_reason,
      'session_review', NEW.session_id,
      jsonb_build_object('session_id', NEW.session_id, 'rating_neutral', true,
        'attendance_proof', false));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS session_review_award_xp ON public.session_reviews;
CREATE TRIGGER session_review_award_xp AFTER INSERT OR UPDATE OF reviewer_id ON public.session_reviews
FOR EACH ROW EXECUTE FUNCTION public.xp_on_session_review_created();

-- Reviews are feedback, not an attendance proof. Preserve historical claims/XP untouched.
-- QR check-in and separate approval authority retain their existing paths.
CREATE OR REPLACE FUNCTION public.apply_review_attendance(p_review_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  RETURN jsonb_build_object('claimed', false, 'xp_granted', false,
    'reason', 'separate_attendance_proof_required');
END;
$$;
REVOKE ALL ON FUNCTION public.xp_on_session_review_created() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_review_attendance(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_review_attendance(uuid) TO service_role;
