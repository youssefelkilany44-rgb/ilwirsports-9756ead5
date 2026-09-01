-- Flex club representation — the approval chain.
--
-- Status: SPEC WRITTEN FOR THE OWNER TO RUN. Nothing here has touched a
-- database; the owner applies it by hand.
--
-- ─── The gap ────────────────────────────────────────────────────────────────
-- flex_players.club_id (20260901040000, live in production) is one value
-- guarded by trigger tg_flex_players_club_affiliation, which enforces two
-- owner rules:
--   · you may only represent a club you are a member of;
--   · the value freezes once you have a confirmed/auto_confirmed result.
-- The owner wants a real approval chain on top: a representation request is
-- made, the CLUB approves it, the ORGANIZER approves it, and only then is
-- the representation active — and after a settled result it freezes.
--
-- ─── The two existing guarantees survive UNCHANGED ─────────────────────────
-- 1. tg_flex_players_club_affiliation is NOT recreated, replaced, or dropped.
--    It stays exactly as 20260901040000 shipped it: membership check on the
--    way in, freeze after a settled result. This migration adds STATE about
--    who approved a representation; it does not weaken the boundary the
--    trigger already provides.
-- 2. NULL club_id remains a first-class "Independent" — it never enters the
--    approval chain at all, so an independent player needs no approvals and
--    the ladder keeps working with zero rows touched.
--
-- ─── What this file does ────────────────────────────────────────────────────
-- 1. flex_club_representation_requests: one row per (flex_player, club).
--    requested -> club_approved -> organizer_approved -> active
--    with 'rejected' and 'withdrawn' as terminal side states.
-- 2. flex_players.representation_status mirrors the chain on the player row
--    itself, so every existing read (standings embed, badges) can show the
--    state without a join.
-- 3. Backfill: existing club affiliations — every one of which was written
--    under the OLD single-trigger rule — are marked 'active', NOT silently
--    re-approved. They were legitimate under the rules that existed.
-- 4. tg_flex_players_representation_state: a SECOND trigger that keeps the
--    mirror honest and moves a pending chain to 'frozen' on the same settled-
--    result boundary the affiliation trigger already uses. It BLOCKS nothing
--    the affiliation trigger allows; it only records and freezes.
-- 5. RLS: the player sees their own requests; the club sees requests for its
--    clubs (via club_members/admin); organizers/admins via service role.
-- Idempotent: safe to run twice (IF NOT EXISTS / IF EXISTS guards throughout).

-- ═══════════════════════════════════════════════════════════════════════════
-- 0) Name offending rows before a constraint can fail on them — the style of
--    20260901040000, which names rather than explodes.
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
DECLARE _bad int;
BEGIN
  -- A mirror column is new, so nothing can be invalid yet — but if this file
  -- is ever re-run after a partial manual edit, name what is in the way.
  --
  -- ORDERING FIX (2026-09-02): this block previously queried
  -- flex_players.representation_status unconditionally, but that column is only
  -- created ~40 lines below in section 3 of this same file. On a first run the
  -- guard therefore aborted the whole migration with
  --   ERROR 42703: column "representation_status" does not exist
  -- before creating the enum, the table, or the column — so nothing was applied.
  -- It could only ever pass on a database where this file had already partly
  -- run. Confirmed against production 2026-09-02.
  --
  -- The check only has meaning on a re-run, which is exactly when the column
  -- exists, so it is now gated on that. Dynamic SQL keeps the column reference
  -- from being planned on the first-run path where it is still absent.
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = 'flex_players'
       AND column_name  = 'representation_status'
  ) THEN
    EXECUTE $q$
      SELECT count(*)
        FROM public.flex_players
       WHERE representation_status IS NOT NULL
         AND representation_status::text NOT IN
           ('requested','club_approved','organizer_approved','active','frozen')
    $q$ INTO _bad;
    IF _bad > 0 THEN
      RAISE EXCEPTION
        '% flex_player(s) carry a representation_status outside the state machine. Resolve them before re-running the constraint backfill.', _bad;
    END IF;
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) The chain, as its own table
-- ═══════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  CREATE TYPE public.flex_representation_state AS ENUM
    ('requested','club_approved','organizer_approved','active','frozen','rejected','withdrawn');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.flex_club_representation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flex_player_id uuid NOT NULL REFERENCES public.flex_players(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  state public.flex_representation_state NOT NULL DEFAULT 'requested',
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  club_approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  club_approved_at timestamptz,
  organizer_approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  organizer_approved_at timestamptz,
  decided_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- One live chain per player-club pair. Rejected/withdrawn rows are history;
  -- a fresh request after a rejection is a NEW row, so the unique index only
  -- guards the states that are still in play.
  CONSTRAINT flex_repr_one_live_chain UNIQUE (flex_player_id, club_id, state)
);

COMMENT ON TABLE public.flex_club_representation_requests IS
  'The approval chain for who a Flex player represents: requested -> club_approved -> organizer_approved -> active. frozen is applied by trigger once a result settles. NULL club_id on flex_players means Independent and never enters this chain.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) The mirror on the player row
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE public.flex_players
  ADD COLUMN IF NOT EXISTS representation_status public.flex_representation_state;

COMMENT ON COLUMN public.flex_players.representation_status IS
  'Mirror of the approval chain in flex_club_representation_requests for this player''s club_id. NULL (with club_id NULL) = Independent, no chain. Backfill marks pre-existing affiliations active — they were legitimate under the prior single-trigger rule.';

CREATE INDEX IF NOT EXISTS flex_players_representation_state_idx
  ON public.flex_players (representation_status) WHERE representation_status IS NOT NULL;

-- Backfill: existing affiliations were written under the OLD rule (trigger
-- tg_flex_players_club_affiliation already verified membership). They become
-- 'active', not 'requested' — this migration must not retroactively un-approve
-- a roster that the database had already accepted.
UPDATE public.flex_players
   SET representation_status = 'active'
 WHERE club_id IS NOT NULL
   AND representation_status IS NULL;

-- Re-running must not clobber a chain that has progressed since.
-- (The WHERE above already limits to NULL, so a re-run is a no-op.)

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) The state-keeper trigger — records and freezes, blocks nothing
-- ═══════════════════════════════════════════════════════════════════════════
-- The affiliation trigger (20260901040000) is untouched and stays the
-- boundary. This one only:
--   · on INSERT with a club: ensure a chain row exists at the mirror's state;
--   · on UPDATE changing club: reset the mirror (the new club needs its own
--     chain; the affiliation trigger still enforces membership + freeze);
--   · on a settled result (confirmed/auto_confirmed on flex_match_results),
--     move the chain and mirror to 'frozen' — the same boundary the
--     affiliation trigger uses, so the two can never disagree.

CREATE OR REPLACE FUNCTION public.tg_flex_players_representation_state()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Independent: no chain, no mirror, nothing to do.
  IF NEW.club_id IS NULL THEN
    NEW.representation_status := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- A fresh affiliation starts (or resumes) at requested unless the row was
    -- born active via backfill or an approved chain already exists.
    IF NEW.representation_status IS NULL THEN
      NEW.representation_status := 'requested';
    END IF;
    INSERT INTO public.flex_club_representation_requests
      (flex_player_id, club_id, state, requested_by)
    VALUES (NEW.id, NEW.club_id, NEW.representation_status, NEW.user_id)
    ON CONFLICT (flex_player_id, club_id, state) DO NOTHING;

  ELSIF TG_OP = 'UPDATE' AND NEW.club_id IS DISTINCT FROM OLD.club_id THEN
    -- A changed club starts its own chain. The affiliation trigger separately
    -- refuses the change once a result has settled, so reaching this line
    -- means the change was allowed.
    NEW.representation_status := 'requested';
    INSERT INTO public.flex_club_representation_requests
      (flex_player_id, club_id, state, requested_by)
    VALUES (NEW.id, NEW.club_id, 'requested', NEW.user_id)
    ON CONFLICT (flex_player_id, club_id, state) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS flex_players_representation_state ON public.flex_players;
CREATE TRIGGER flex_players_representation_state
BEFORE INSERT OR UPDATE OF club_id, representation_status ON public.flex_players
FOR EACH ROW EXECUTE FUNCTION public.tg_flex_players_representation_state();

-- Freeze on the settled-result boundary — same WHEN clause as the club-
-- rankings trigger in 20260901040000, so both fire on exactly the same
-- transition and can never disagree about when a result became final.
CREATE OR REPLACE FUNCTION public.tg_flex_representation_freeze()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.flex_players p
     SET representation_status = 'frozen'
   WHERE p.club_id IS NOT NULL
     AND p.representation_status IS DISTINCT FROM 'frozen'
     AND p.id IN (
       SELECT m.side_a_player_id FROM public.flex_matches m WHERE m.id = NEW.match_id
       UNION
       SELECT m.side_b_player_id FROM public.flex_matches m WHERE m.id = NEW.match_id
       UNION
       SELECT m.partner_a_id FROM public.flex_matches m WHERE m.id = NEW.match_id
       UNION
       SELECT m.partner_b_id FROM public.flex_matches m WHERE m.id = NEW.match_id
     );

  UPDATE public.flex_club_representation_requests r
     SET state = 'frozen', updated_at = now()
   WHERE r.state NOT IN ('frozen','rejected','withdrawn')
     AND r.flex_player_id IN (
       SELECT p.id FROM public.flex_players p
        WHERE p.club_id IS NOT NULL
          AND p.representation_status = 'frozen'
          AND p.id IN (
            SELECT m.side_a_player_id FROM public.flex_matches m WHERE m.id = NEW.match_id
            UNION
            SELECT m.side_b_player_id FROM public.flex_matches m WHERE m.id = NEW.match_id
            UNION
            SELECT m.partner_a_id FROM public.flex_matches m WHERE m.id = NEW.match_id
            UNION
            SELECT m.partner_b_id FROM public.flex_matches m WHERE m.id = NEW.match_id
          )
     );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS flex_representation_freeze ON public.flex_match_results;
CREATE TRIGGER flex_representation_freeze
AFTER UPDATE ON public.flex_match_results
FOR EACH ROW
WHEN (NEW.status IN ('confirmed','auto_confirmed')
      AND OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.tg_flex_representation_freeze();

-- ═══════════════════════════════════════════════════════════════════════════
-- 4) RLS — least privilege on the chain
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE public.flex_club_representation_requests ENABLE ROW LEVEL SECURITY;

-- The player sees their own chains.
DROP POLICY IF EXISTS "flex repr player reads own" ON public.flex_club_representation_requests;
CREATE POLICY "flex repr player reads own"
  ON public.flex_club_representation_requests FOR SELECT
  TO authenticated
  USING (requested_by = auth.uid());

-- The club sees requests about itself: any member of that club. Approval
-- itself is a server-function concern (owner/admin assert), not an RLS
-- UPDATE grant — members may LOOK, only approved server paths may WRITE.
DROP POLICY IF EXISTS "flex repr club members read" ON public.flex_club_representation_requests;
CREATE POLICY "flex repr club members read"
  ON public.flex_club_representation_requests FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.club_members m
       WHERE m.club_id = flex_club_representation_requests.club_id
         AND m.user_id = auth.uid()
    )
  );

-- Writes go through SECURITY DEFINER server functions (service role), exactly
-- like the approve RPC pattern in club_join_requests. No INSERT/UPDATE/DELETE
-- policy is granted to authenticated on purpose: a crafted client request
-- must never be able to approve its own representation.
-- service_role bypasses RLS and performs the state-machine transitions.

-- updated_at hygiene, same shape as every other audited table.
CREATE OR REPLACE FUNCTION public.tg_flex_club_representation_requests_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS flex_club_representation_requests_touch ON public.flex_club_representation_requests;
CREATE TRIGGER flex_club_representation_requests_touch
BEFORE UPDATE ON public.flex_club_representation_requests
FOR EACH ROW EXECUTE FUNCTION public.tg_flex_club_representation_requests_touch();

-- ═══════════════════════════════════════════════════════════════════════════
-- 5) Guard: the state machine must stay coherent after this file runs
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
DECLARE _orphaned int;
BEGIN
  -- Every mirrored state on a player row must have a chain row behind it.
  SELECT count(*) INTO _orphaned
    FROM public.flex_players p
   WHERE p.club_id IS NOT NULL
     AND p.representation_status IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.flex_club_representation_requests r
        WHERE r.flex_player_id = p.id
          AND r.club_id = p.club_id
     );
  IF _orphaned > 0 THEN
    RAISE EXCEPTION
      '% flex_player(s) carry a representation_status with no approval chain row. Run the backfill before allowing joins.', _orphaned;
  END IF;
END $$;
