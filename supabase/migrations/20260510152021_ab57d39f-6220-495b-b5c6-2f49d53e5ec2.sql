-- Enums
DO $$ BEGIN
  CREATE TYPE public.tournament_format AS ENUM ('single_elim','round_robin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tournament_status AS ENUM ('draft','open','live','completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- tournaments columns
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS format public.tournament_format NOT NULL DEFAULT 'single_elim',
  ADD COLUMN IF NOT EXISTS status public.tournament_status NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS max_teams int NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS bracket_size int;

-- tournament_teams
CREATE TABLE IF NOT EXISTS public.tournament_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL,
  club_id uuid,
  name text NOT NULL,
  seed int,
  captain_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tt_tournament ON public.tournament_teams(tournament_id);
ALTER TABLE public.tournament_teams ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "teams read" ON public.tournament_teams;
CREATE POLICY "teams read" ON public.tournament_teams FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "teams self register" ON public.tournament_teams;
CREATE POLICY "teams self register" ON public.tournament_teams FOR INSERT TO authenticated
  WITH CHECK (
    captain_id = auth.uid()
    AND (club_id IS NULL OR public.is_club_admin(club_id, auth.uid()))
  );

DROP POLICY IF EXISTS "teams captain manage" ON public.tournament_teams;
CREATE POLICY "teams captain manage" ON public.tournament_teams FOR UPDATE TO authenticated
  USING (
    captain_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND (t.created_by = auth.uid() OR (t.club_id IS NOT NULL AND public.is_club_admin(t.club_id, auth.uid()))))
    OR public.has_role(auth.uid(),'admin')
  );

DROP POLICY IF EXISTS "teams captain delete" ON public.tournament_teams;
CREATE POLICY "teams captain delete" ON public.tournament_teams FOR DELETE TO authenticated
  USING (
    captain_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND (t.created_by = auth.uid() OR (t.club_id IS NOT NULL AND public.is_club_admin(t.club_id, auth.uid()))))
    OR public.has_role(auth.uid(),'admin')
  );

-- tournament_matches extra cols
ALTER TABLE public.tournament_matches
  ADD COLUMN IF NOT EXISTS bracket_slot int,
  ADD COLUMN IF NOT EXISTS next_match_id uuid REFERENCES public.tournament_matches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS home_team_id uuid REFERENCES public.tournament_teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS away_team_id uuid REFERENCES public.tournament_teams(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tm_tournament_round ON public.tournament_matches(tournament_id, round);
CREATE INDEX IF NOT EXISTS idx_tm_completed ON public.tournament_matches(tournament_id, completed_at);

-- mvp votes
CREATE TABLE IF NOT EXISTS public.tournament_mvp_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL,
  voter_id uuid NOT NULL,
  candidate_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(match_id, voter_id)
);
CREATE INDEX IF NOT EXISTS idx_mvp_match ON public.tournament_mvp_votes(match_id);
ALTER TABLE public.tournament_mvp_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mvp read" ON public.tournament_mvp_votes;
CREATE POLICY "mvp read" ON public.tournament_mvp_votes FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "mvp vote own" ON public.tournament_mvp_votes;
CREATE POLICY "mvp vote own" ON public.tournament_mvp_votes FOR INSERT TO authenticated
  WITH CHECK (voter_id = auth.uid());

DROP POLICY IF EXISTS "mvp delete own" ON public.tournament_mvp_votes;
CREATE POLICY "mvp delete own" ON public.tournament_mvp_votes FOR DELETE TO authenticated
  USING (voter_id = auth.uid());

-- Trigger: advance winner to next_match_id slot
CREATE OR REPLACE FUNCTION public.tournament_match_advance_winner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _winner_team uuid;
  _winner_club uuid;
BEGIN
  IF NEW.completed_at IS NULL OR NEW.next_match_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.home_score IS NULL OR NEW.away_score IS NULL THEN RETURN NEW; END IF;
  IF NEW.home_score = NEW.away_score THEN RETURN NEW; END IF;

  IF NEW.home_score > NEW.away_score THEN
    _winner_team := NEW.home_team_id;
    _winner_club := NEW.home_club;
  ELSE
    _winner_team := NEW.away_team_id;
    _winner_club := NEW.away_club;
  END IF;

  UPDATE public.tournament_matches
    SET home_team_id = COALESCE(home_team_id, _winner_team),
        home_club = COALESCE(home_club, _winner_club)
    WHERE id = NEW.next_match_id AND home_team_id IS NULL;

  UPDATE public.tournament_matches
    SET away_team_id = COALESCE(away_team_id, _winner_team),
        away_club = COALESCE(away_club, _winner_club)
    WHERE id = NEW.next_match_id AND home_team_id IS NOT NULL AND away_team_id IS NULL;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_match_advance ON public.tournament_matches;
CREATE TRIGGER trg_match_advance AFTER UPDATE ON public.tournament_matches
  FOR EACH ROW EXECUTE FUNCTION public.tournament_match_advance_winner();

-- Trigger: MVP resolve
CREATE OR REPLACE FUNCTION public.tournament_mvp_resolve()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _top uuid;
BEGIN
  SELECT candidate_user_id INTO _top
    FROM public.tournament_mvp_votes
    WHERE match_id = NEW.match_id
    GROUP BY candidate_user_id
    ORDER BY count(*) DESC, min(created_at) ASC
    LIMIT 1;
  IF _top IS NOT NULL THEN
    UPDATE public.tournament_matches SET mvp_user_id = _top WHERE id = NEW.match_id;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_mvp_resolve ON public.tournament_mvp_votes;
CREATE TRIGGER trg_mvp_resolve AFTER INSERT ON public.tournament_mvp_votes
  FOR EACH ROW EXECUTE FUNCTION public.tournament_mvp_resolve();

-- Realtime
ALTER TABLE public.tournament_matches REPLICA IDENTITY FULL;
ALTER TABLE public.tournament_mvp_votes REPLICA IDENTITY FULL;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_matches;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_mvp_votes;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;