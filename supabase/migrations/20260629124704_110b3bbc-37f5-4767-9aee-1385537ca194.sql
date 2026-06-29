
-- user_sports: allow each player to manage their own sport entries
CREATE POLICY "user_sports insert self" ON public.user_sports
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "user_sports update self" ON public.user_sports
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "user_sports delete self" ON public.user_sports
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- tournament_mvp_votes: allow each player to cast their own vote
CREATE POLICY "tournament_mvp_votes insert self" ON public.tournament_mvp_votes
  FOR INSERT TO authenticated WITH CHECK (voter_id = auth.uid());
