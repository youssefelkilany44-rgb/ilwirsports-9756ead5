-- Club ownership transfer: atomic, owner-only, audited.
-- The clubs feature is FeatureGate-gated; this migration MUST be applied to
-- prod before transferClubOwnership() works there (until then the RPC resolves
-- to PGRST202 "function not found" and the server fn surfaces a clean error).

CREATE TABLE IF NOT EXISTS public.club_ownership_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL,
  previous_owner uuid NOT NULL,
  new_owner uuid NOT NULL,
  actor uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.club_ownership_audit TO authenticated;
GRANT ALL ON public.club_ownership_audit TO service_role;

ALTER TABLE public.club_ownership_audit ENABLE ROW LEVEL SECURITY;

-- Club admins / platform admins can read their club's ownership history.
CREATE POLICY "club ownership audit read by admins"
ON public.club_ownership_audit
FOR SELECT
TO authenticated
USING (
  public.is_club_admin(club_id, auth.uid())
  OR public.has_role(auth.uid(), 'admin'::public.app_role)
);

CREATE INDEX IF NOT EXISTS idx_club_ownership_audit_club
  ON public.club_ownership_audit(club_id, created_at DESC);

-- Atomic ownership transfer. SECURITY DEFINER so the owner_id update + the two
-- role flips + the audit insert all commit together (a function body runs in a
-- single transaction). Guarded by an explicit owner check — never trust the
-- caller's claim of ownership.
CREATE OR REPLACE FUNCTION public.transfer_club_ownership(_club_id uuid, _new_owner uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _caller uuid := auth.uid();
  _current_owner uuid;
BEGIN
  IF _caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT owner_id INTO _current_owner FROM public.clubs WHERE id = _club_id;
  IF _current_owner IS NULL THEN
    RAISE EXCEPTION 'Club not found';
  END IF;

  -- Only the current owner may transfer ownership.
  IF _current_owner <> _caller THEN
    RAISE EXCEPTION 'Only the club owner can transfer ownership';
  END IF;

  IF _new_owner = _caller THEN
    RAISE EXCEPTION 'You already own this club';
  END IF;

  -- The recipient must already be a member of the club.
  IF NOT EXISTS (
    SELECT 1 FROM public.club_members WHERE club_id = _club_id AND user_id = _new_owner
  ) THEN
    RAISE EXCEPTION 'New owner must be a club member';
  END IF;

  UPDATE public.clubs SET owner_id = _new_owner WHERE id = _club_id;
  UPDATE public.club_members SET role = 'owner'
    WHERE club_id = _club_id AND user_id = _new_owner;
  UPDATE public.club_members SET role = 'admin'
    WHERE club_id = _club_id AND user_id = _caller;

  INSERT INTO public.club_ownership_audit (club_id, previous_owner, new_owner, actor)
  VALUES (_club_id, _caller, _new_owner, _caller);
END;
$$;

GRANT EXECUTE ON FUNCTION public.transfer_club_ownership(uuid, uuid) TO authenticated;
