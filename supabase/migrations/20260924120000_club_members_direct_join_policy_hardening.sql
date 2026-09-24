-- PR #14 FINAL RLS CLOSURE — harden public.club_members direct INSERT.
--
-- Defect: the "club_members self join" INSERT policy allowed ANY authenticated
-- user to insert their own roster row (user_id = auth.uid()) with ANY role,
-- regardless of clubs.join_policy / clubs.is_recruiting. A crafted PostgREST
-- INSERT therefore bypassed joinClub()/assertClubOpenForJoin() and could walk
-- into request-only or closed clubs, or self-assign owner/admin.
--
-- Fix (forward-only; policy metadata only — no columns, indexes, constraints,
-- or data movement; no table rewrite; no historical migration edited):
--   * ordinary users may directly insert ONLY their own 'member' row into a
--     club that exists with join_policy = 'open' AND is_recruiting;
--   * the creator-owner bootstrap row (exactly the trg_clubs_after_insert
--     shape) stays permitted so club creation keeps working;
--   * club staff (owner/admin via is_club_admin) and platform admins keep
--     their existing manage capability (owner/admin member-management flows,
--     approval-driven and paid-plan roster adds);
--   * SECURITY DEFINER paths (trg_clubs_after_insert,
--     approve_club_join_request, service_role) are untouched and remain the
--     authority for request/closed admissions.
--
-- Canonical predicate: public.club_allows_direct_join(uuid), so the server
-- gate (assertClubOpenForJoin in src/lib/clubs.functions.ts) and RLS share
-- one join_policy/is_recruiting definition and cannot drift apart.

CREATE OR REPLACE FUNCTION public.club_allows_direct_join(_club_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.clubs c
     WHERE c.id = _club_id
       AND c.join_policy = 'open'
       AND c.is_recruiting IS TRUE
  );
$$;

REVOKE EXECUTE ON FUNCTION public.club_allows_direct_join(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_allows_direct_join(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "club_members self join" ON public.club_members;

CREATE POLICY "club_members self join"
  ON public.club_members FOR INSERT TO authenticated
  WITH CHECK (
    -- Club staff and platform admins keep their existing manage capability.
    public.is_club_admin(club_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    -- Ordinary self-join: own 'member' row into an open, recruiting club only.
    OR (
      user_id = auth.uid()
      AND role = 'member'::public.club_role
      AND public.club_allows_direct_join(club_id)
    )
    -- Creator-owner bootstrap: exactly the trg_clubs_after_insert shape.
    -- No escalation: role is fixed to 'owner' and the inserter must BE the
    -- club's recorded owner_id; re-inserts hit UNIQUE(club_id, user_id).
    OR (
      user_id = auth.uid()
      AND role = 'owner'::public.club_role
      AND EXISTS (
        SELECT 1
          FROM public.clubs c
         WHERE c.id = club_id
           AND c.owner_id = auth.uid()
      )
    )
  );

COMMENT ON FUNCTION public.club_allows_direct_join(uuid) IS
  'PR #14 RLS closure: canonical direct-join gate. True only for an existing club with join_policy=open and is_recruiting. Mirrors assertClubOpenForJoin in src/lib/clubs.functions.ts.';
