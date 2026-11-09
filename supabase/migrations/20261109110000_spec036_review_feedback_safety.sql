-- Spec036 safety slice: REVIEW REQUIRED, NOT APPLIED by this source change.
-- Installed routines inspected 2026-11-09. Existing review/XP unique indexes confirmed.
-- Apply only after coordinator reviews pg_get_functiondef and lock activity; transactional DDL.
-- Verify routine signatures (especially can_view_session) on target before applying.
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

CREATE OR REPLACE FUNCTION public.claim_guest_session_review(
  p_review_id uuid,
  p_user_id uuid,
  p_email_hash text,
  p_claim_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_review record;
  v_visibility text;
  v_is_host boolean := false;
  v_joined boolean := false;
  v_attendance jsonb;
  v_email_hash text := lower(btrim(COALESCE(p_email_hash, '')));
  v_token_hash text := lower(btrim(COALESCE(p_claim_token_hash, '')));
BEGIN
  IF p_review_id IS NULL OR p_user_id IS NULL
     OR v_email_hash !~ '^[0-9a-f]{64}$'
     OR v_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;

  SELECT sr.id, sr.session_id, sr.reviewer_id, sr.reviewer_kind, sr.status,
         sr.guest_email_hash, sr.claim_token_hash
    INTO v_review
    FROM public.session_reviews AS sr
   WHERE sr.id = p_review_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;

  -- Idempotent for the account that already owns the row; refused for everybody else.
  IF v_review.reviewer_id = p_user_id THEN
    RETURN jsonb_build_object(
      'claimed', true, 'reason', 'already_claimed',
      'review_id', v_review.id, 'status', v_review.status, 'attendance', NULL
    );
  END IF;
  IF v_review.reviewer_id IS NOT NULL OR v_review.reviewer_kind <> 'guest' THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;
  IF v_review.guest_email_hash IS NULL OR v_review.guest_email_hash <> v_email_hash THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;
  IF v_review.claim_token_hash IS NULL OR v_review.claim_token_hash <> v_token_hash THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;

  -- Fail closed on visibility, exactly like the public review reads.
  SELECT lower(COALESCE(s.visibility::text, '')) INTO v_visibility
    FROM public.sessions AS s
   WHERE s.id = v_review.session_id;
  IF v_visibility IS DISTINCT FROM 'public' THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;

  -- A host cannot review their own session, so a host can never claim a review of it.
  SELECT EXISTS (
    SELECT 1 FROM public.sessions AS s
     WHERE s.id = v_review.session_id AND s.host_id = p_user_id
  ) INTO v_is_host;
  IF v_is_host THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;

  -- Ownership comes from confirmed auth email + browser-held claim token, not roster membership.
  -- One review per account and session (session_reviews_session_reviewer_unique).
  IF EXISTS (
    SELECT 1 FROM public.session_reviews AS sr
     WHERE sr.session_id = v_review.session_id AND sr.reviewer_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;

  BEGIN
    UPDATE public.session_reviews
       SET reviewer_id = p_user_id,
           reviewer_kind = 'member',
           guest_name = NULL,
           guest_email_hash = NULL,
           ip_hash = NULL,
           claim_token_hash = NULL
     WHERE id = v_review.id;
  EXCEPTION WHEN unique_violation THEN
    -- A concurrent review by the same account won the race.
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END;

  -- The claimed row is a member review now, so the shipped review-attendance entry point decides
  -- whether it holds a claim and earns XP. It is idempotent and derives everything from the row;
  -- a `pending` review is held for the staff check and grants no XP.
  v_attendance := public.apply_review_attendance(v_review.id);

  RETURN jsonb_build_object(
    'claimed', true,
    'reason', 'claimed',
    'review_id', v_review.id,
    'status', v_review.status,
    'attendance', v_attendance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_guest_session_review(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_session_review(uuid, uuid, text, text) TO service_role;
