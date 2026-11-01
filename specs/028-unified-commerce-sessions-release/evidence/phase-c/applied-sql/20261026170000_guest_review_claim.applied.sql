SET lock_timeout = '8s';
-- 20261026170000_guest_review_claim.sql — a guest review claimed by the account that owns its email.
-- Forward-only. Idempotent: safe to re-run.
--
-- Purpose (owner decision D2/D12): a guest posts a review with an email. If that address belongs to an
-- account that JOINED the session, the player can prove control of it with a one-tap sign-in link and
-- turn the guest row into their own member review. Nothing here is QR proof:
--   * session_participants is never written; verified_attendance stays false;
--   * the row keeps its `pending` status, so a claimed review still waits for the staff check;
--   * the claim only ever happens after the account's own VERIFIED auth email is hashed server-side and
--     compared with guest_email_hash, plus the unguessable claim token stored at post time.
--
-- The claim token is what makes a review id non-credential: the browser that posted the review keeps a
-- random token in sessionStorage, and only its SHA-256 hash is stored here. Without the token a caller
-- who guesses a review id can do nothing.
--
-- Refusals are deliberately indistinguishable: unknown review, wrong email hash, wrong token, private
-- session, host, waitlist, already claimed, already reviewed all raise `claim_refused`.
--
-- Live verification (read-only, run after apply):
--   SELECT count(*) AS claimable FROM public.session_reviews
--    WHERE reviewer_kind = 'guest' AND claim_token_hash IS NOT NULL;
--   SELECT count(*) AS claimed FROM public.session_reviews
--    WHERE reviewer_kind = 'member' AND guest_email_hash IS NULL AND status = 'pending';
--   SELECT p.proname, p.prosecdef, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
--     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname = 'public' AND p.proname IN ('claim_guest_session_review', 'submit_guest_session_review');

-- 1. The claim token hash. Nullable: a review posted without a token simply cannot be claimed.
ALTER TABLE public.session_reviews ADD COLUMN IF NOT EXISTS claim_token_hash text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.session_reviews'::regclass
       AND conname = 'session_reviews_claim_token_hash_check'
  ) THEN
    ALTER TABLE public.session_reviews
      ADD CONSTRAINT session_reviews_claim_token_hash_check
      CHECK (claim_token_hash IS NULL OR claim_token_hash ~ '^[0-9a-f]{64}$');
  END IF;
END
$$;

-- The column is deliberately NOT added to the authenticated column allowlist granted in
-- 20261022097000_session_reviews.sql: no client may read the claim token hash.

-- 2. Guest submission that also records the claim token hash, in the same transaction as the insert.
--    The eight-argument form stays as it is for callers that do not offer a claim.
CREATE OR REPLACE FUNCTION public.submit_guest_session_review(
  _session_id uuid,
  _stars integer,
  _tags text[],
  _review_text text,
  _consent_public boolean,
  _guest_name text,
  _guest_email_hash text,
  _ip_hash text,
  _claim_token_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_review_id uuid;
  v_token_hash text := NULLIF(btrim(COALESCE(_claim_token_hash, '')), '');
BEGIN
  IF v_token_hash IS NOT NULL AND v_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_claim_token_hash' USING ERRCODE = '22023';
  END IF;

  -- The eight-argument entry point owns every content, window, duplicate and rate rule.
  v_review_id := public.submit_guest_session_review(
    _session_id, _stars, _tags, _review_text, _consent_public,
    _guest_name, _guest_email_hash, _ip_hash
  );

  IF v_token_hash IS NOT NULL THEN
    UPDATE public.session_reviews AS sr
       SET claim_token_hash = v_token_hash
     WHERE sr.id = v_review_id;
  END IF;

  RETURN v_review_id;
END;
$$;

-- 3. The one entry point for a claim. Service role only: the caller has already proved the email.
--    Returns {"claimed": boolean, "reason": text, "review_id": uuid, "status": text, "attendance": jsonb}
--      claimed   the review now belongs to p_user_id
--      reason    claimed | already_claimed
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

-- 4. Privileges. Both claim paths are server-only; the client reaches them through the server
--    functions, never directly.
REVOKE ALL ON FUNCTION public.submit_guest_session_review(uuid, integer, text[], text, boolean, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_guest_session_review(uuid, integer, text[], text, boolean, text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.claim_guest_session_review(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_session_review(uuid, uuid, text, text) TO service_role;

COMMENT ON COLUMN public.session_reviews.claim_token_hash IS
  'SHA-256 of the browser-held claim token. Proves the claimer posted this review; never granted to a client.';
COMMENT ON FUNCTION public.claim_guest_session_review(uuid, uuid, text, text) IS
  'Converts a guest review into a member review for the account whose VERIFIED email hash matches. Never QR attendance, never sets verified_attendance. Service role only.';
