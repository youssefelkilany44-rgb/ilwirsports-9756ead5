-- Who a Flex player represents, and which formats a league may run.
--
-- Safe to run more than once.
--
-- ─── The gap ────────────────────────────────────────────────────────────────
-- A Team League team has carried `club_id` since it shipped: registerForLeague
-- Season takes one and the club page can say "competing in". The Flex ladder —
-- where the PLAYER is the competition unit — had nothing. flex_players is
-- season_id, user_id, division_id, rating, rating_deviation, status, joined_at
-- and that is all, so a club could field ten players in a ladder and its own
-- page could not name one of them.
--
-- Two rules the owner set, both enforced here rather than in the picker:
--   · you may only represent a club you actually belong to;
--   · the badge freezes once you have a settled result — leaving the club in
--     March does not rewrite the match you played in February. That is the
--     same rule already stated for teams: a team keeps its historical club
--     association for past seasons.
-- NULL is a first-class answer and reads as "Independent". Most of the ladder
-- will be independent, and that must never look like missing data.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) A Team League runs 11v11 or 5v5. A pickup session still runs anything.
-- ═══════════════════════════════════════════════════════════════════════════
-- sessions.play_format keeps its full whitelist (5v5/7v7/9v9/11v11 football,
-- 4v4/5v5/6v6 futsal) because real session rows carry those values. A LEAGUE
-- is the surface with rosters, squad locks and standings, and the owner scoped
-- those to the two formats ILWIR actually operates.

DO $$
DECLARE _bad int;
BEGIN
  SELECT count(*) INTO _bad
    FROM public.leagues
   WHERE play_format IS NOT NULL AND play_format NOT IN ('11v11','5v5');
  IF _bad > 0 THEN
    -- Named rather than left to a bare constraint violation, so whoever runs
    -- this knows exactly what is in the way. Nothing in the app writes this
    -- column yet, so this should be unreachable.
    RAISE EXCEPTION
      '% league(s) carry a play_format outside (11v11, 5v5). Decide what each should become before narrowing the constraint.', _bad;
  END IF;
END $$;

ALTER TABLE public.leagues DROP CONSTRAINT IF EXISTS leagues_play_format_check;
ALTER TABLE public.leagues
  ADD CONSTRAINT leagues_play_format_check
  CHECK (play_format IS NULL OR play_format IN ('11v11','5v5'));

COMMENT ON COLUMN public.leagues.play_format IS
  'Squad format for a team-league season: 11v11 (Football) or 5v5 (Futsal). NULL for a sport with no squad shape. Sessions use the wider sessions.play_format whitelist; the two are deliberately different.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) flex_players.club_id — who this player represents in this season
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.flex_players
  ADD COLUMN IF NOT EXISTS club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.flex_players.club_id IS
  'The club this player represents for this season. NULL = Independent, which is a real answer and not missing data. Membership is verified and the value frozen once a result is settled — see tg_flex_players_club_affiliation.';

-- The club competition page reads "our players in this ladder" off this.
CREATE INDEX IF NOT EXISTS flex_players_club_idx
  ON public.flex_players (club_id) WHERE club_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.tg_flex_players_club_affiliation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Independent. Always allowed, on the way in and on the way out.
  IF NEW.club_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- You cannot put a club's name on your results without belonging to it.
  -- Checked here rather than in the picker because the picker is not the
  -- boundary: a crafted request would otherwise claim any club in the country.
  IF NOT EXISTS (
    SELECT 1 FROM public.club_members m
     WHERE m.club_id = NEW.club_id AND m.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'You can only represent a club you are a member of.';
  END IF;

  -- Frozen after the first settled result. Changing it later would silently
  -- move finished matches to a club that did not play them.
  IF TG_OP = 'UPDATE' AND NEW.club_id IS DISTINCT FROM OLD.club_id THEN
    IF EXISTS (
      SELECT 1
        FROM public.flex_matches m
        JOIN public.flex_match_results r ON r.match_id = m.id
       WHERE OLD.id = ANY (ARRAY[m.side_a_player_id, m.side_b_player_id,
                                 m.partner_a_id, m.partner_b_id])
         AND r.status IN ('confirmed','auto_confirmed')
    ) THEN
      RAISE EXCEPTION
        'You have already played a match this season. The club you represent is fixed for the rest of it.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS flex_players_club_affiliation ON public.flex_players;
CREATE TRIGGER flex_players_club_affiliation
BEFORE INSERT OR UPDATE OF club_id ON public.flex_players
FOR EACH ROW EXECUTE FUNCTION public.tg_flex_players_club_affiliation();

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) A settled Flex result credits the player's club
-- ═══════════════════════════════════════════════════════════════════════════
-- club_rankings has been read by the club page since 20260510145948 and
-- written by exactly one thing: tournament_match_settle, on a club-vs-club
-- tournament fixture. A club whose members only ever played the Flex ladder
-- had an all-zero leaderboard on its own page.
--
-- Same scoring as that trigger, deliberately — 3 for a win, 0 for a loss —
-- so the two sources cannot disagree about what a point is. Where it differs
-- is who gets credited: a tournament fixture is club versus club and credits
-- every member; a Flex match is one player, so only that player is credited.
--
-- Fires on the transition INTO a settled state, matching the standings and
-- rating triggers, so auto-confirmation and an admin override both count.

CREATE OR REPLACE FUNCTION public.tg_flex_result_club_rankings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _m record;
  _p record;
  _won boolean;
BEGIN
  SELECT side_a_player_id, side_b_player_id, partner_a_id, partner_b_id
    INTO _m
    FROM public.flex_matches WHERE id = NEW.match_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  FOR _p IN
    SELECT p.id, p.user_id, p.club_id,
           (p.id IN (_m.side_a_player_id, _m.partner_a_id)) AS on_side_a
      FROM public.flex_players p
     WHERE p.id = ANY (ARRAY[_m.side_a_player_id, _m.side_b_player_id,
                             _m.partner_a_id, _m.partner_b_id])
       AND p.club_id IS NOT NULL
  LOOP
    _won := (NEW.winner_side = 'a') = _p.on_side_a;

    INSERT INTO public.club_rankings (club_id, user_id, points, wins, losses)
    VALUES (_p.club_id, _p.user_id,
            CASE WHEN _won THEN 3 ELSE 0 END,
            CASE WHEN _won THEN 1 ELSE 0 END,
            CASE WHEN _won THEN 0 ELSE 1 END)
    ON CONFLICT (club_id, user_id) DO UPDATE SET
      points = club_rankings.points + EXCLUDED.points,
      wins   = club_rankings.wins   + EXCLUDED.wins,
      losses = club_rankings.losses + EXCLUDED.losses,
      updated_at = now();
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS flex_result_club_rankings ON public.flex_match_results;
CREATE TRIGGER flex_result_club_rankings
AFTER UPDATE ON public.flex_match_results
FOR EACH ROW
WHEN (NEW.status IN ('confirmed','auto_confirmed')
      AND OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.tg_flex_result_club_rankings();
