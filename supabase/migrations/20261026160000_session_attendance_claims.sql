SET lock_timeout = '8s';
-- 20261026160000_session_attendance_claims.sql — a joined player's review marks them as played, and
-- earns attendance XP once the session is confirmed. Forward-only. Idempotent: safe to re-run.
--
-- Purpose: a player who JOINED a session but did not scan the QR check-in can review it after the
-- session ends. That member review records:
--   1. a labelled CLAIM ("played, per review") that the host can see. It is NOT QR proof:
--      session_participants is never written (status and attended_at stay exactly as they were), and
--      the claim never counts as QR attendance, MVP, golden, payouts or article indexability.
--   2. attendance XP: reason review_attendance, 40 XP (the same amount as QR session_attended), once
--      per claim, only when (a) the review has PASSED the staff check (status visible; pending and
--      flagged do not pass) and (b) the session is confirmed. A free session is confirmed. A paid session
--      is confirmed when its participant_payments row is approved (the same rule as the lineup tick).
--      Pending host approval is not confirmed.
--
-- ONE entry point holds every rule: public.apply_review_attendance(p_review_id uuid) returns jsonb.
-- It derives everything from the review row, the participant row, the session and the payment row,
-- never from caller input. It is idempotent: calling it twice grants once. The triggers only call it.
--
-- Moderation: hiding or deleting the review removes the claim and reverses the XP it granted (a negative
-- review_attendance row, plus the boost companion and the reward points it produced). Restoring the
-- review to a live status re-creates the claim and re-grants the XP once (the net is checked, so a
-- restore never double-grants). Approving a pending review (status visible) grants the XP once.
--
-- Session confirmation for XP: sessions.fee_cents <= 0, or an approved participant_payments row.
-- QR check-in cannot happen after end_at (every check-in path refuses now() > COALESCE(end_at, ...)),
-- and a review needs end_at <= now(), so one player cannot earn both QR and review attendance XP,
-- except in the single instant now() = end_at.
--
-- Live verification (read-only, run after apply):
--   SELECT count(*) AS claims FROM public.session_attendance_claims;
--   SELECT count(*) AS review_attendance_rows, COALESCE(sum(amount), 0) AS net_xp
--     FROM public.xp_events WHERE reason::text = 'review_attendance';
--   SELECT tgname FROM pg_trigger
--    WHERE (tgrelid = 'public.session_reviews'::regclass AND tgname LIKE 'session_review_attendance%')
--       OR (tgrelid = 'public.participant_payments'::regclass AND tgname LIKE 'payment_review_attendance%');

-- 1. The new XP reason. Additive. Never session_attended: host ops builds its QR attended list from that.
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'review_attendance';

-- 2. Claims. One per session and player, tied to the review that created it.
CREATE TABLE IF NOT EXISTS public.session_attendance_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  review_id uuid NOT NULL UNIQUE REFERENCES public.session_reviews(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'review' CHECK (source = 'review'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT session_attendance_claims_session_user_unique UNIQUE (session_id, user_id)
);

CREATE INDEX IF NOT EXISTS session_attendance_claims_user_idx
  ON public.session_attendance_claims (user_id);

ALTER TABLE public.session_attendance_claims ENABLE ROW LEVEL SECURITY;

-- Readable by the claimant, the session's host, and staff. Same staff roles as the session_reviews policy.
DROP POLICY IF EXISTS session_attendance_claims_select_claimant_host_staff ON public.session_attendance_claims;
CREATE POLICY session_attendance_claims_select_claimant_host_staff
  ON public.session_attendance_claims FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.is_session_host(session_id, (SELECT auth.uid()))
    OR (
      (SELECT auth.uid()) IS NOT NULL
      AND (
        public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'moderator'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'store_manager'::public.app_role)
        OR public.has_role((SELECT auth.uid()), 'tournament_manager'::public.app_role)
      )
    )
  );

-- No write policy and no write grant for anon or authenticated: only the functions below (running as the
-- owner) and the service role write claims. The review id is not granted to signed-in players.
REVOKE ALL ON TABLE public.session_attendance_claims FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, session_id, user_id, source, created_at) ON TABLE public.session_attendance_claims TO authenticated;
GRANT ALL ON TABLE public.session_attendance_claims TO service_role;

-- 3. The one entry point. Converges the claim and the attendance XP to what the rules say now.
--    Return: {"claimed": boolean, "xp_granted": boolean, "reason": text}
--      claimed     the review holds a claim after this call
--      xp_granted  review attendance XP is live for this player and session after this call
--      reason      granted | already_granted | reversed | not_confirmed | held_for_check | claimed
--                  | review_not_live | not_joined | host | claim_conflict | not_member | review_not_found
CREATE OR REPLACE FUNCTION public.apply_review_attendance(p_review_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_review record;
  v_is_host boolean := false;
  v_joined boolean := false;
  v_free boolean := false;
  v_paid boolean := false;
  v_live boolean := false;
  v_passed boolean := false;
  v_claimed boolean := false;
  v_confirmed boolean := false;
  v_desired boolean := false;
  v_net integer := 0;
  v_points integer := 0;
  v_boost integer := 0;
  v_reason text := 'review_not_live';
  v_grant_xp constant integer := 40;
  v_xp_ref uuid;
  v_rev_ref uuid;
  v_rev_id uuid;
BEGIN
  SELECT sr.id, sr.session_id, sr.reviewer_id, sr.reviewer_kind, sr.status
    INTO v_review
    FROM public.session_reviews AS sr
   WHERE sr.id = p_review_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('claimed', false, 'xp_granted', false, 'reason', 'review_not_found');
  END IF;
  -- Guest reviews have no reviewer id: nothing to claim, nothing to grant.
  IF v_review.reviewer_kind IS DISTINCT FROM 'member' OR v_review.reviewer_id IS NULL THEN
    RETURN jsonb_build_object('claimed', false, 'xp_granted', false, 'reason', 'not_member');
  END IF;

  -- One writer per player and session, so two calls cannot both grant.
  PERFORM pg_advisory_xact_lock(
    hashtext('review_attendance:' || v_review.reviewer_id::text || ':' || v_review.session_id::text)
  );

  v_live := v_review.status IN ('visible', 'pending', 'flagged');
  -- Only a review the staff check has passed earns XP. Pending (still being checked) and flagged do not.
  v_passed := v_review.status = 'visible';

  SELECT EXISTS (
    SELECT 1 FROM public.sessions AS s
     WHERE s.id = v_review.session_id AND s.host_id = v_review.reviewer_id
  ) INTO v_is_host;

  SELECT EXISTS (
    SELECT 1 FROM public.session_participants AS sp
     WHERE sp.session_id = v_review.session_id
       AND sp.user_id = v_review.reviewer_id
       AND sp.status::text = 'joined'
  ) INTO v_joined;

  SELECT COALESCE(s.fee_cents, 0) <= 0 INTO v_free
    FROM public.sessions AS s
   WHERE s.id = v_review.session_id;

  SELECT EXISTS (
    SELECT 1 FROM public.participant_payments AS pp
     WHERE pp.session_id = v_review.session_id
       AND pp.user_id = v_review.reviewer_id
       AND pp.status::text = 'approved'
  ) INTO v_paid;

  -- Claim: live review -> keep or create (joined, not host); not live -> remove.
  IF NOT v_live THEN
    DELETE FROM public.session_attendance_claims AS c WHERE c.review_id = v_review.id;
    v_claimed := false;
    v_reason := 'review_not_live';
  ELSIF EXISTS (SELECT 1 FROM public.session_attendance_claims AS c WHERE c.review_id = v_review.id) THEN
    v_claimed := true;
    v_reason := 'claimed';
  ELSIF v_is_host THEN
    v_claimed := false;
    v_reason := 'host';
  ELSIF NOT v_joined THEN
    v_claimed := false;
    v_reason := 'not_joined';
  ELSE
    INSERT INTO public.session_attendance_claims (session_id, user_id, review_id, source)
    VALUES (v_review.session_id, v_review.reviewer_id, v_review.id, 'review')
    ON CONFLICT DO NOTHING;
    v_claimed := EXISTS (SELECT 1 FROM public.session_attendance_claims AS c WHERE c.review_id = v_review.id);
    v_reason := CASE WHEN v_claimed THEN 'claimed' ELSE 'claim_conflict' END;
  END IF;

  -- XP: wanted = claim held AND confirmed. Net is what the ledger holds now for this player and session.
  v_confirmed := v_free OR v_paid;
  v_desired := v_claimed AND v_confirmed AND v_passed;

  SELECT COALESCE(SUM(x.amount), 0)::integer INTO v_net
    FROM public.xp_events AS x
   WHERE x.user_id = v_review.reviewer_id
     AND x.reason::text = 'review_attendance'
     AND x.metadata->>'session_id' = v_review.session_id::text;

  IF v_desired AND v_net = 0 THEN
    v_xp_ref := gen_random_uuid();
    INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, metadata)
    VALUES (
      v_review.reviewer_id, v_grant_xp, 'review_attendance'::public.xp_reason, 'session_review', v_xp_ref,
      jsonb_build_object('session_id', v_review.session_id, 'review_id', v_review.id,
                         'provenance', 'review', 'verified', false, 'direction', 'grant')
    );
    v_net := v_grant_xp;
    v_reason := 'granted';
  ELSIF v_desired THEN
    v_reason := 'already_granted';
  ELSIF v_net > 0 THEN
    -- Reverse the attendance XP this player holds for this session.
    v_rev_ref := gen_random_uuid();
    INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, metadata)
    VALUES (
      v_review.reviewer_id, -v_net, 'review_attendance'::public.xp_reason, 'session_review', v_rev_ref,
      jsonb_build_object('session_id', v_review.session_id, 'review_id', v_review.id,
                         'provenance', 'review', 'verified', false, 'direction', 'reversal')
    )
    RETURNING id INTO v_rev_id;

    -- The boost companions that the granted XP produced (boost_bonus rows point at the grant row).
    SELECT COALESCE(SUM(b.amount), 0)::integer INTO v_boost
      FROM public.xp_events AS b
     WHERE b.user_id = v_review.reviewer_id
       AND b.reason::text = 'boost_bonus'
       AND b.ref_type = 'xp_event'
       AND b.ref_id IN (
         SELECT a.id FROM public.xp_events AS a
          WHERE a.user_id = v_review.reviewer_id
            AND a.reason::text = 'review_attendance'
            AND a.metadata->>'session_id' = v_review.session_id::text
       );
    IF v_boost > 0 THEN
      INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, metadata)
      VALUES (
        v_review.reviewer_id, -v_boost, 'boost_bonus'::public.xp_reason, 'xp_event', v_rev_id,
        jsonb_build_object('session_id', v_review.session_id, 'source_reason', 'review_attendance',
                           'direction', 'reversal')
      );
    END IF;

    -- The reward points those rows minted (grant rows and their boost companions). Debit the net.
    SELECT COALESCE(SUM(r.delta), 0)::integer INTO v_points
      FROM public.reward_points_ledger AS r
     WHERE r.user_id = v_review.reviewer_id
       AND (
         (r.ref_type = 'session_review' AND r.ref_id IN (
            SELECT a.ref_id FROM public.xp_events AS a
             WHERE a.user_id = v_review.reviewer_id
               AND a.reason::text = 'review_attendance'
               AND a.metadata->>'session_id' = v_review.session_id::text))
         OR (r.ref_type = 'xp_event' AND r.ref_id IN (
            SELECT a.id FROM public.xp_events AS a
             WHERE a.user_id = v_review.reviewer_id
               AND a.reason::text = 'review_attendance'
               AND a.metadata->>'session_id' = v_review.session_id::text))
       );
    IF v_points > 0 THEN
      INSERT INTO public.reward_points_ledger (user_id, delta, source, ref_type, ref_id, metadata)
      VALUES (
        v_review.reviewer_id, -v_points, 'xp_event_reversal', 'session_review', v_rev_ref,
        jsonb_build_object('reason', 'review_attendance', 'session_id', v_review.session_id,
                           'direction', 'reversal')
      );
    END IF;

    v_net := 0;
    v_reason := 'reversed';
  ELSIF v_claimed AND NOT v_confirmed THEN
    v_reason := 'not_confirmed';
  ELSIF v_claimed AND NOT v_passed THEN
    v_reason := 'held_for_check';
  END IF;

  RETURN jsonb_build_object('claimed', v_claimed, 'xp_granted', v_net > 0, 'reason', v_reason);
END;
$$;

-- 4. Trigger: a member review inserted live, or restored to a live status, calls the entry point.
CREATE OR REPLACE FUNCTION public.claim_attendance_from_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IN ('visible', 'pending', 'flagged') THEN
    -- Fail-safe: the XP side feature must never stop a review from being saved. A failure is logged.
    BEGIN
      PERFORM public.apply_review_attendance(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'apply_review_attendance failed for review % (%): %', NEW.id, SQLSTATE, SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$$;

-- 5. Trigger: hiding or deleting a review removes its claim and reverses its XP (via the same entry point).
CREATE OR REPLACE FUNCTION public.release_attendance_claim_for_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IN ('hidden', 'deleted') THEN
    -- Fail-safe: a moderation action must still succeed if the reversal logic errors. A failure is logged.
    BEGIN
      PERFORM public.apply_review_attendance(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'apply_review_attendance (release) failed for review % (%): %', NEW.id, SQLSTATE, SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$$;

-- 6. Trigger: a payment decision can confirm a paid player's member review (grant) or unconfirm it (reverse).
CREATE OR REPLACE FUNCTION public.apply_review_attendance_on_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_review_id uuid;
BEGIN
  FOR v_review_id IN
    SELECT sr.id
      FROM public.session_reviews AS sr
     WHERE sr.session_id = NEW.session_id
       AND sr.reviewer_id = NEW.user_id
       AND sr.reviewer_kind = 'member'
  LOOP
    -- Fail-safe: this runs on the payment path. A payment decision must NEVER fail because of the XP
    -- side feature, so any error here is logged as a warning and the payment write proceeds.
    BEGIN
      PERFORM public.apply_review_attendance(v_review_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'apply_review_attendance (payment) failed for review % (%): %', v_review_id, SQLSTATE, SQLERRM;
    END;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS session_review_attendance_claim_insert ON public.session_reviews;
CREATE TRIGGER session_review_attendance_claim_insert
AFTER INSERT ON public.session_reviews
FOR EACH ROW EXECUTE FUNCTION public.claim_attendance_from_review();

DROP TRIGGER IF EXISTS session_review_attendance_claim_restore ON public.session_reviews;
CREATE TRIGGER session_review_attendance_claim_restore
AFTER UPDATE OF status ON public.session_reviews
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('visible', 'pending', 'flagged'))
EXECUTE FUNCTION public.claim_attendance_from_review();

DROP TRIGGER IF EXISTS session_review_attendance_claim_release ON public.session_reviews;
CREATE TRIGGER session_review_attendance_claim_release
AFTER UPDATE OF status ON public.session_reviews
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('hidden', 'deleted'))
EXECUTE FUNCTION public.release_attendance_claim_for_review();

DROP TRIGGER IF EXISTS payment_review_attendance_sync ON public.participant_payments;
CREATE TRIGGER payment_review_attendance_sync
AFTER INSERT OR UPDATE OF status ON public.participant_payments
FOR EACH ROW EXECUTE FUNCTION public.apply_review_attendance_on_payment();

-- 7. Function privileges. The entry point is for the service role only. Triggers run as the owner.
REVOKE ALL ON FUNCTION public.apply_review_attendance(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_review_attendance(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.claim_attendance_from_review() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_attendance_claim_for_review() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_review_attendance_on_payment() FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.session_attendance_claims IS
  'A joined player''s member review marks them as played. A labelled claim, never QR attendance: session_participants and attendance counts are not written. Its XP (review_attendance) is granted by apply_review_attendance.';
COMMENT ON FUNCTION public.apply_review_attendance(uuid) IS
  'Single entry point for review claims and review attendance XP. Derives everything from the review row. Idempotent. Returns {claimed, xp_granted, reason}.';
