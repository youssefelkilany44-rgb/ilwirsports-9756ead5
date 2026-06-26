
CREATE TABLE IF NOT EXISTS public.session_mvp_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  game_number int DEFAULT NULL,
  voter_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  nominee_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS session_mvp_votes_unique_scope_idx
  ON public.session_mvp_votes (session_id, COALESCE(game_number, -1), voter_user_id);
CREATE INDEX IF NOT EXISTS session_mvp_votes_session_idx ON public.session_mvp_votes(session_id);
CREATE INDEX IF NOT EXISTS session_mvp_votes_nominee_idx ON public.session_mvp_votes(nominee_user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_mvp_votes TO authenticated;
GRANT ALL ON public.session_mvp_votes TO service_role;

ALTER TABLE public.session_mvp_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mvp_vote_attendee_write" ON public.session_mvp_votes;
CREATE POLICY "mvp_vote_attendee_write" ON public.session_mvp_votes
  FOR ALL TO authenticated
  USING (voter_user_id = auth.uid())
  WITH CHECK (
    voter_user_id = auth.uid()
    AND nominee_user_id <> auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.session_participants sp
      WHERE sp.session_id = session_mvp_votes.session_id
        AND sp.user_id = auth.uid()
        AND sp.status = 'attended'
    )
  );

DROP POLICY IF EXISTS "mvp_vote_read" ON public.session_mvp_votes;
CREATE POLICY "mvp_vote_read" ON public.session_mvp_votes
  FOR SELECT TO authenticated
  USING (public.is_session_participant(session_id, auth.uid()));

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS mvp_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mvp_resolved_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS mvp_voting_closes_at timestamptz DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'session_mvp_votes'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.session_mvp_votes';
  END IF;
END$$;
