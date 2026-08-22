-- Tournament bracket integrity: stop a single feeder's winner filling BOTH
-- slots of the next match.
--
-- Bug (tournament_match_advance_winner, migration 20260510152021): the two
-- advancement UPDATEs run unconditionally in sequence. For an empty next match
-- (home NULL, away NULL) the first sets next.home = winner, and then the second
-- — WHERE home IS NOT NULL AND away IS NULL — sees the just-written home and
-- ALSO sets next.away = winner. So the first feeder to complete puts its winner
-- into BOTH slots (a team drawn to play itself), and when the sibling feeder
-- completes both slots are full, so the real other finalist is silently dropped.
-- This corrupts every multi-round knockout bracket.
--
-- Fix:
--   * Only advance on the NULL → NOT NULL completion transition (OLD.completed_at
--     IS NULL), so re-saves of an already-completed match never re-place a team.
--   * Place the winner into home if empty, ELSE away (IF NOT FOUND), so each
--     feeder fills exactly one slot.
--   * Guard both writes so a team can never occupy both slots of the same match.

CREATE OR REPLACE FUNCTION public.tournament_match_advance_winner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _winner_team uuid;
  _winner_club uuid;
BEGIN
  IF NEW.completed_at IS NULL OR NEW.next_match_id IS NULL THEN RETURN NEW; END IF;
  -- Advance once, only when the match first becomes completed.
  IF OLD.completed_at IS NOT NULL THEN RETURN NEW; END IF;
  IF NEW.home_score IS NULL OR NEW.away_score IS NULL THEN RETURN NEW; END IF;
  IF NEW.home_score = NEW.away_score THEN RETURN NEW; END IF;

  IF NEW.home_score > NEW.away_score THEN
    _winner_team := NEW.home_team_id;
    _winner_club := NEW.home_club;
  ELSE
    _winner_team := NEW.away_team_id;
    _winner_club := NEW.away_club;
  END IF;

  -- Fill the home slot if it is open and the winner is not already the away side.
  UPDATE public.tournament_matches
    SET home_team_id = _winner_team,
        home_club = _winner_club
    WHERE id = NEW.next_match_id
      AND home_team_id IS NULL
      AND away_team_id IS DISTINCT FROM _winner_team;

  -- Otherwise fill the away slot (each feeder claims exactly one slot).
  IF NOT FOUND THEN
    UPDATE public.tournament_matches
      SET away_team_id = _winner_team,
          away_club = _winner_club
      WHERE id = NEW.next_match_id
        AND away_team_id IS NULL
        AND home_team_id IS DISTINCT FROM _winner_team;
  END IF;

  RETURN NEW;
END $$;
