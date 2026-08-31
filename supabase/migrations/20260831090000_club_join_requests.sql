-- Asking to join a club, instead of walking in.
--
-- `joinClub` inserted `role: 'member'` on tap, unconditionally, until
-- `clubs.is_recruiting` was finally given teeth. That made a club shuttable —
-- but shut and open were still the only two states. A club that wants to know
-- who is joining had nothing between "anyone walks in" and "nobody gets in".
-- The approve/decline queue that exists for PAID club plans (club_memberships,
-- 20260616212848) had no equivalent for plain membership.
--
-- Three doors now, on one column:
--   open    — instant join, exactly as before. The default; nothing changes
--             for the ~113 public hubs or any club that never touches this.
--   request — a join request the owner or a club admin approves or declines.
--   closed  — nobody gets in, and the Recruiting pill goes out.
--
-- `is_recruiting` stays the display flag every existing surface already reads
-- (ClubCard, the public club page, the generated summary). A trigger keeps it
-- in step with the policy, so none of that code has to change and the pill
-- keeps meaning exactly what a reader thinks it means: you can get in.

-- Column and constraint added separately, and each guarded on its own. An
-- `ADD COLUMN IF NOT EXISTS ... CHECK (...)` is one statement: if a prior run
-- of this file stopped part-way, the column can exist with no constraint, and
-- the re-run skips the whole statement — leaving the check permanently
-- missing. Guarding them apart makes the re-run converge either way.
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS join_policy text NOT NULL DEFAULT 'open';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'clubs_join_policy_check'
       AND conrelid = 'public.clubs'::regclass
  ) THEN
    ALTER TABLE public.clubs
      ADD CONSTRAINT clubs_join_policy_check
      CHECK (join_policy IN ('open','request','closed'));
  END IF;
END $$;

COMMENT ON COLUMN public.clubs.join_policy IS
  'open = instant join; request = owner/admin approves a club_join_requests row; closed = nobody. is_recruiting is derived from this by trigger.';

-- Existing clubs that had already closed recruitment keep that meaning.
UPDATE public.clubs SET join_policy = 'closed'
 WHERE is_recruiting = false AND join_policy = 'open';

CREATE OR REPLACE FUNCTION public.tg_clubs_sync_recruiting()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- The pill answers "can I get in?", so a request-only club is still
  -- recruiting. Only a closed one is not.
  NEW.is_recruiting := (NEW.join_policy <> 'closed');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS clubs_sync_recruiting ON public.clubs;
CREATE TRIGGER clubs_sync_recruiting
BEFORE INSERT OR UPDATE OF join_policy ON public.clubs
FOR EACH ROW EXECUTE FUNCTION public.tg_clubs_sync_recruiting();

-- ─── The queue ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.club_join_requests (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id        uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message        text CHECK (message IS NULL OR length(message) <= 500),
  status         text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','approved','declined','withdrawn')),
  decided_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at     timestamptz,
  decline_reason text CHECK (decline_reason IS NULL OR length(decline_reason) <= 500),
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- One OPEN request per person per club. A decline is not a life sentence —
-- someone who was turned down can ask again later, so the uniqueness is
-- partial rather than a plain UNIQUE(club_id, user_id).
CREATE UNIQUE INDEX IF NOT EXISTS club_join_requests_one_open
  ON public.club_join_requests (club_id, user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS club_join_requests_club_idx
  ON public.club_join_requests (club_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS club_join_requests_user_idx
  ON public.club_join_requests (user_id, status);

GRANT SELECT, INSERT, UPDATE ON public.club_join_requests TO authenticated;
GRANT ALL ON public.club_join_requests TO service_role;
ALTER TABLE public.club_join_requests ENABLE ROW LEVEL SECURITY;

-- A request is between one person and one club's staff. Nobody else reads it.
DROP POLICY IF EXISTS "club join requests read" ON public.club_join_requests;
CREATE POLICY "club join requests read"
  ON public.club_join_requests FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_club_admin(club_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );

DROP POLICY IF EXISTS "club join requests ask" ON public.club_join_requests;
CREATE POLICY "club join requests ask"
  ON public.club_join_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- The requester may withdraw; the club's staff may decide. Both are UPDATEs,
-- and the trigger below is what stops one being used to do the other's job.
DROP POLICY IF EXISTS "club join requests decide" ON public.club_join_requests;
CREATE POLICY "club join requests decide"
  ON public.club_join_requests FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_club_admin(club_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (
    user_id = auth.uid()
    OR public.is_club_admin(club_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );

CREATE OR REPLACE FUNCTION public.tg_club_join_requests_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _is_staff boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1 FROM public.club_members m
      WHERE m.club_id = NEW.club_id AND m.user_id = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'You are already a member of this club';
    END IF;
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'A new request starts as pending';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE. A settled request stays settled; asking again means a new row.
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been settled';
  END IF;

  _is_staff := public.is_club_admin(OLD.club_id, auth.uid())
               OR public.has_role(auth.uid(), 'admin'::public.app_role);

  IF NEW.status = 'withdrawn' THEN
    IF OLD.user_id <> auth.uid() THEN
      RAISE EXCEPTION 'Only the person who asked can withdraw a request';
    END IF;
  ELSIF NEW.status IN ('approved','declined') THEN
    IF NOT _is_staff THEN
      RAISE EXCEPTION 'Only the club owner or an admin can decide a join request';
    END IF;
    NEW.decided_by := auth.uid();
    NEW.decided_at := now();
  ELSE
    RAISE EXCEPTION 'A request can only be approved, declined or withdrawn';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS club_join_requests_guard ON public.club_join_requests;
CREATE TRIGGER club_join_requests_guard
BEFORE INSERT OR UPDATE ON public.club_join_requests
FOR EACH ROW EXECUTE FUNCTION public.tg_club_join_requests_guard();

-- ─── Approving is one transaction ───────────────────────────────────────────
-- Settling the request and creating the membership must not be able to happen
-- half-way: a request marked approved with no member row would leave someone
-- believing they were in, with no way to ask again.

CREATE OR REPLACE FUNCTION public.approve_club_join_request(_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _club uuid;
  _user uuid;
  _status text;
BEGIN
  SELECT club_id, user_id, status INTO _club, _user, _status
    FROM public.club_join_requests WHERE id = _request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;
  IF _status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been settled';
  END IF;
  IF NOT (public.is_club_admin(_club, auth.uid())
          OR public.has_role(auth.uid(), 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'Only the club owner or an admin can decide a join request';
  END IF;

  -- club_members has UNIQUE (club_id, user_id) from 20260510100008, so a
  -- second approval of the same person is a no-op rather than a duplicate.
  INSERT INTO public.club_members (club_id, user_id, role)
  VALUES (_club, _user, 'member')
  ON CONFLICT (club_id, user_id) DO NOTHING;

  UPDATE public.club_join_requests
     SET status = 'approved', decided_by = auth.uid(), decided_at = now()
   WHERE id = _request_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.approve_club_join_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_club_join_request(uuid) TO authenticated, service_role;
