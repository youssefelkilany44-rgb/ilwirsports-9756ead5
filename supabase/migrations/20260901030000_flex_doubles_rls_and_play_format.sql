-- The doubles ladder's RLS gap, and the play format a Team League never had.
--
-- The score-sheet signing race and the entry-fee lock that were originally
-- drafted here now live in 20260901020000_concurrency_and_season_integrity.sql,
-- which lands the same two fixes. Duplicating a CREATE OR REPLACE of the same
-- function across two files makes which definition survives depend on load
-- order, so they are not repeated.
--
-- Safe to run more than once.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) A doubles partner was told they could report, and the database said no
-- ═══════════════════════════════════════════════════════════════════════════
-- flex_matches carries four players for a 2v2: side_a_player_id,
-- side_b_player_id, partner_a_id, partner_b_id. Every RLS policy on
-- flex_matches and flex_match_results names only the first two.
--
-- reportFlexResult and confirmFlexResult both build `participants` from all
-- four and let a partner through, so in every doubles match the two partners
-- see the report and confirm buttons, tap them, and get an RLS refusal. Half
-- the players in the doubles ladder could not record a single result.

DROP POLICY IF EXISTS "flex_matches side or organizer update" ON public.flex_matches;
CREATE POLICY "flex_matches side or organizer update" ON public.flex_matches
FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.flex_players p
          WHERE p.id = ANY (ARRAY[flex_matches.side_a_player_id, flex_matches.side_b_player_id,
                                  flex_matches.partner_a_id, flex_matches.partner_b_id])
            AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
             WHERE s.id = flex_matches.season_id
               AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role)))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.flex_players p
          WHERE p.id = ANY (ARRAY[flex_matches.side_a_player_id, flex_matches.side_b_player_id,
                                  flex_matches.partner_a_id, flex_matches.partner_b_id])
            AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
             WHERE s.id = flex_matches.season_id
               AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role)))
);

DROP POLICY IF EXISTS "flex_match_results reporter insert" ON public.flex_match_results;
CREATE POLICY "flex_match_results reporter insert"
  ON public.flex_match_results FOR INSERT TO authenticated
  WITH CHECK (
    reported_by = auth.uid()
    AND EXISTS (SELECT 1 FROM public.flex_matches m
                JOIN public.flex_players p
                  ON p.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id,
                                       m.partner_a_id, m.partner_b_id])
                WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "flex_match_results opponent or organizer update" ON public.flex_match_results;
CREATE POLICY "flex_match_results opponent or organizer update" ON public.flex_match_results
FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.flex_matches m
          JOIN public.flex_players p
            ON p.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id,
                                 m.partner_a_id, m.partner_b_id])
          WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.flex_matches m
             JOIN public.league_seasons s ON s.id = m.season_id
             JOIN public.leagues l ON l.id = s.league_id
             WHERE m.id = flex_match_results.match_id
               AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role)))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.flex_matches m
          JOIN public.flex_players p
            ON p.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id,
                                 m.partner_a_id, m.partner_b_id])
          WHERE m.id = flex_match_results.match_id AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.flex_matches m
             JOIN public.league_seasons s ON s.id = m.season_id
             JOIN public.leagues l ON l.id = s.league_id
             WHERE m.id = flex_match_results.match_id
               AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role)))
);

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) leagues.play_format — a Team League never recorded how many a side
-- ═══════════════════════════════════════════════════════════════════════════
-- `sessions.play_format` has existed since 20260511205638. A league — the
-- surface that actually names eleven starters and a bench — had nothing, so
-- the team sheet could not tell a captain how many players it wanted, and a
-- Football league and a Futsal league were indistinguishable to the roster.
--
-- Nullable, and backfilled ONLY for Football. Stamping '11v11' on every row
-- would label the Padel and Tennis leagues as eleven-a-side football, which is
-- worse than no answer: an invented value reads as a recorded one. NULL means
-- "this competition has no squad shape", and the team sheet says so.

ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS play_format text;

COMMENT ON COLUMN public.leagues.play_format IS
  'Squad format for team sports: 11v11 / 9v9 / 7v7 / 5v5 (Football), 6v6 / 5v5 / 4v4 (Futsal). NULL for sports with no squad shape. Mirrors sessions.play_format; the whitelist lives in src/lib/play-format.ts.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'leagues_play_format_check'
       AND conrelid = 'public.leagues'::regclass
  ) THEN
    ALTER TABLE public.leagues
      ADD CONSTRAINT leagues_play_format_check
      CHECK (play_format IS NULL OR play_format IN
             ('4v4','5v5','6v6','7v7','9v9','11v11'));
  END IF;
END $$;

-- Football is the only sport whose default is not a guess: an eleven-a-side
-- league is what "Football league" means here. Scoped to NULL so a re-run
-- cannot overwrite a format an organizer has since chosen.
UPDATE public.leagues
   SET play_format = '11v11'
 WHERE play_format IS NULL AND sport = 'Football';
