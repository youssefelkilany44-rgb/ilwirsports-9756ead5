CREATE TABLE public.flex_feed_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.flex_matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, user_id, emoji)
);

GRANT SELECT, INSERT, DELETE ON public.flex_feed_reactions TO authenticated;
GRANT ALL ON public.flex_feed_reactions TO service_role;

ALTER TABLE public.flex_feed_reactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authed users can read reactions"
  ON public.flex_feed_reactions FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users insert own reactions"
  ON public.flex_feed_reactions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own reactions"
  ON public.flex_feed_reactions FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX flex_feed_reactions_match_idx ON public.flex_feed_reactions(match_id);
CREATE INDEX flex_feed_reactions_user_idx ON public.flex_feed_reactions(user_id);