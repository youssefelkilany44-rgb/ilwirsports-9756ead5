CREATE OR REPLACE FUNCTION public.propagate_session_invite_revocation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL AND NEW.token IS NOT NULL THEN
    UPDATE public.session_invites si
       SET revoked_at = NEW.revoked_at, revoked_by = NEW.revoked_by
     WHERE si.session_id = NEW.session_id
       AND si.id <> NEW.id
       AND si.revoked_at IS NULL
       AND si.invited_user_id IN (
         SELECT j.user_id FROM public.session_invite_joins j WHERE j.invite_id = NEW.id
       );
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.propagate_session_invite_revocation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_propagate_session_invite_revocation ON public.session_invites;
CREATE TRIGGER trg_propagate_session_invite_revocation
AFTER UPDATE OF revoked_at ON public.session_invites
FOR EACH ROW EXECUTE FUNCTION public.propagate_session_invite_revocation();