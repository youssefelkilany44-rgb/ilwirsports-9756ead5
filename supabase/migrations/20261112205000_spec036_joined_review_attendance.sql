-- Spec036 A89 (12 Nov 2026): review-confirmed attendance +40 XP, owner requested.
-- Forward-only, no TRUNCATE, no altered QR proof privileges; require lock-plan validation.
SET lock_timeout = '8s';
SET statement_timeout = '90s';
CREATE OR REPLACE FUNCTION public.apply_review_attendance(p_review_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_review record;
  v_is_host boolean := false;
  v_session_ok boolean := false;
  v_qr_attended boolean := false;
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

  v_live := v_review.status IN ('visible', 'pending');
  -- A89: an eligible joined-member review counts on submission, including pending.
  -- A later hidden/deleted/flagged state reverses the review-sourced XP.
  v_passed := v_review.status IN ('visible', 'pending');

  SELECT EXISTS (SELECT 1 FROM public.sessions s
                 WHERE s.id = v_review.session_id AND s.host_id = v_review.reviewer_id),
         EXISTS (SELECT 1 FROM public.sessions s
                 WHERE s.id = v_review.session_id AND s.end_at <= now()
                   AND s.status::text <> 'cancelled')
    INTO v_is_host, v_session_ok;
  v_live := v_live AND v_session_ok;


  SELECT EXISTS (
    SELECT 1 FROM public.session_participants AS sp
     WHERE sp.session_id = v_review.session_id
       AND sp.user_id = v_review.reviewer_id
       AND sp.status::text = 'joined'
       AND sp.attended_at IS NULL
  ) INTO v_joined;
  SELECT EXISTS (
    SELECT 1 FROM public.session_participants sp
     WHERE sp.session_id = v_review.session_id AND sp.user_id = v_review.reviewer_id
       AND sp.attended_at IS NOT NULL
  ) INTO v_qr_attended;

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
  -- Owner rule: joined non-host review, independent of payment approval.
  v_confirmed := v_joined AND v_session_ok AND NOT v_is_host;
  v_desired := v_claimed AND v_confirmed AND v_passed AND NOT v_qr_attended;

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
REVOKE ALL ON FUNCTION public.apply_review_attendance(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_review_attendance(uuid) TO service_role;

-- Review-attested attendance remains distinguished from QR provenance in XP metadata.
-- One unique signed-in review per session, host exclusion and reversible rewards.
CREATE OR REPLACE FUNCTION public.review_validated_player_counts(_session_ids uuid[])
RETURNS TABLE(session_id uuid, review_player_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $count$
  SELECT s.id AS session_id, count(DISTINCT c.user_id)::integer AS review_player_count
    FROM public.sessions s
    JOIN public.session_attendance_claims c ON c.session_id = s.id
    JOIN public.session_reviews r ON r.id = c.review_id
      AND r.session_id = c.session_id AND r.reviewer_id = c.user_id
    JOIN public.session_participants p ON p.session_id = c.session_id AND p.user_id = c.user_id
   WHERE cardinality(_session_ids) <= 200 AND s.id = ANY(_session_ids)
     AND s.status::text <> 'cancelled' AND s.end_at <= now()
     AND s.host_id <> c.user_id AND p.status::text = 'joined'
     AND p.attended_at IS NULL AND r.reviewer_kind = 'member'
     AND r.deleted_at IS NULL AND r.status IN ('pending','visible')
     AND (s.visibility::text = 'public' OR public.can_view_session(s.id, auth.uid()))
   GROUP BY s.id;
$count$;
REVOKE ALL ON FUNCTION public.review_validated_player_counts(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_validated_player_counts(uuid[]) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.session_attendance_leaderboard_facts()
RETURNS TABLE(session_id uuid, user_id uuid, attended_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $facts$
  SELECT combined.session_id, combined.user_id, MIN(combined.attended_at)
    FROM (
      SELECT sp.session_id, sp.user_id, sp.attended_at
        FROM public.session_participants sp WHERE sp.attended_at IS NOT NULL
      UNION ALL
      SELECT c.session_id, c.user_id, c.created_at
        FROM public.session_attendance_claims c
        JOIN public.session_reviews r ON r.id = c.review_id
          AND r.session_id = c.session_id AND r.reviewer_id = c.user_id
        JOIN public.sessions s ON s.id = c.session_id
        JOIN public.session_participants p ON p.session_id = c.session_id AND p.user_id = c.user_id
       WHERE s.status::text <> 'cancelled' AND s.end_at <= now()
         AND s.host_id <> c.user_id AND p.status::text = 'joined' AND p.attended_at IS NULL
         AND r.reviewer_kind = 'member' AND r.status IN ('pending','visible')
         AND r.deleted_at IS NULL
    ) combined
   GROUP BY combined.session_id, combined.user_id;
$facts$;
REVOKE ALL ON FUNCTION public.session_attendance_leaderboard_facts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.session_attendance_leaderboard_facts() TO service_role;

-- Replace only the three exact attendance aggregates in installed refresh_leaderboards.
-- Never TRUNCATE; preserve the advisory locking and all other board predicates.
DO $rewrite$
DECLARE
  v_definition text;
  v_needle text := 'FROM public.session_participants sp JOIN _eligible e ON e.user_id = sp.user_id';
  v_replacement text := 'FROM public.session_attendance_leaderboard_facts() sp JOIN _eligible e ON e.user_id = sp.user_id';
  v_count integer;
BEGIN
  SELECT pg_get_functiondef('public.refresh_leaderboards()'::regprocedure) INTO v_definition;
  v_count := (length(v_definition) - length(replace(v_definition, v_needle, ''))) / length(v_needle);
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'refuse_unsafe_leaderboard_rewrite: expected 3 attendance reads, found %', v_count;
  END IF;
  EXECUTE replace(v_definition, v_needle, v_replacement);
END;
$rewrite$;

CREATE OR REPLACE FUNCTION public.reconcile_review_attendance_after_qr()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $qr$
DECLARE v_review_id uuid;
BEGIN
  IF NEW.attended_at IS NOT NULL AND (OLD.attended_at IS NULL OR OLD.status IS DISTINCT FROM NEW.status) THEN
    SELECT r.id INTO v_review_id FROM public.session_reviews r
      WHERE r.session_id=NEW.session_id AND r.reviewer_id=NEW.user_id LIMIT 1;
    IF v_review_id IS NOT NULL THEN
      BEGIN
        PERFORM public.apply_review_attendance(v_review_id);
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'review attendance QR reconcile failed: %', SQLERRM;
      END;
    END IF;
  END IF;
  RETURN NEW;
END;
$qr$;
DROP TRIGGER IF EXISTS review_attendance_qr_reconcile ON public.session_participants;
CREATE TRIGGER review_attendance_qr_reconcile
AFTER UPDATE OF status, attended_at ON public.session_participants
FOR EACH ROW EXECUTE FUNCTION public.reconcile_review_attendance_after_qr();
REVOKE ALL ON FUNCTION public.reconcile_review_attendance_after_qr() FROM PUBLIC, anon, authenticated;

DO $backfill$
DECLARE v_id uuid;
BEGIN
  FOR v_id IN SELECT r.id
    FROM public.session_reviews r JOIN public.sessions s ON s.id=r.session_id
    JOIN public.session_participants p ON p.session_id=r.session_id AND p.user_id=r.reviewer_id
   WHERE r.reviewer_kind='member' AND r.status IN ('visible','pending')
     AND r.deleted_at IS NULL AND s.end_at <= now() AND s.status::text <> 'cancelled'
     AND s.host_id <> r.reviewer_id AND p.status::text = 'joined' AND p.attended_at IS NULL
   ORDER BY r.created_at DESC LIMIT 200
  LOOP
    PERFORM public.apply_review_attendance(v_id);
  END LOOP;
END;
$backfill$;

COMMENT ON FUNCTION public.apply_review_attendance(uuid) IS
'Owner A89: joined non-host review on ended game gives one review-source claim and net +40 review_attendance XP. Never QR-stamped; idempotent/reversible.';
COMMENT ON FUNCTION public.session_attendance_leaderboard_facts() IS
'QR or joined-member review-attested event per (session,user), counted once.';
