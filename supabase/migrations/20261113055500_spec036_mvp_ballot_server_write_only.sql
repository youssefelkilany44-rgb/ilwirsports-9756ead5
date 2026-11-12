-- Spec036 A97 security follow-up: all MVP ballots use the authenticated
-- server function; clients may read scoped results but cannot write ballots.
-- Historical policy permitted an attendee to INSERT, UPDATE or DELETE votes
-- without deadline/nominee validation. Service-side castMvpVote validates the
-- 48-hour window, joined/attended membership, host privilege, candidate roll,
-- no-self-vote, and the unique one-ballot constraint before inserting as the
-- service role. Keep SELECT under mvp_vote_read RLS.
DROP POLICY IF EXISTS mvp_vote_attendee_write ON public.session_mvp_votes;
REVOKE INSERT, UPDATE, DELETE ON public.session_mvp_votes
  FROM PUBLIC, anon, authenticated;
