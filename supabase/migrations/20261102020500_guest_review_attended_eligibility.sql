-- Preserve checked-in players' eligibility without changing attendance or XP.
-- The original migration remains immutable; this replacement is forward-only.
SET lock_timeout = '8s';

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

  -- A checked-in player may already have advanced from joined to attended.
  -- This only permits claiming the review; the existing attendance authority
  -- still decides any claim or XP and the participant row is never modified.
  SELECT EXISTS (
    SELECT 1 FROM public.session_participants AS sp
     WHERE sp.session_id = v_review.session_id
       AND sp.user_id = p_user_id
       AND (sp.status::text = 'joined'
            OR (sp.status::text = 'attended' AND sp.attended_at IS NOT NULL))
  ) INTO v_joined;
  IF NOT v_joined THEN
    RAISE EXCEPTION 'claim_refused' USING ERRCODE = '42501';
  END IF;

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
