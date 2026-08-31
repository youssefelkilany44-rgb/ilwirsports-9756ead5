-- Substitutions join the score-sheet event vocabulary.
--
-- 20260831060000 shipped league_match_event_kind with
-- ('goal','own_goal','assist','yellow','red'); a fixture could record who
-- scored and who was booked but never who came on. The enum gains
-- 'substitution': the event's user_id is the player COMING ON and the event's
-- note (already accepted by addMatchEvent) names the player going off.
-- (PG 12+ allows ADD VALUE inside a transaction; the value is simply not
-- usable until the transaction commits, which is fine here.)
ALTER TYPE public.league_match_event_kind ADD VALUE IF NOT EXISTS 'substitution';
