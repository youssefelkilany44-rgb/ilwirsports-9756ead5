
-- =========================================================================
-- PART 1: classify_account — empty search_path + fully-qualified references
-- =========================================================================
CREATE OR REPLACE FUNCTION public.classify_account(
  _user_id uuid,
  _kind public.account_kind,
  _reason text DEFAULT NULL
)
RETURNS public.account_classifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _row public.account_classifications;
BEGIN
  IF _actor IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.has_role(_actor, 'admin'::public.app_role)
       OR public.has_role(_actor, 'moderator'::public.app_role)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.account_classifications (user_id, account_kind, classified_by, classified_at, reason)
  VALUES (_user_id, _kind, _actor, pg_catalog.now(), _reason)
  ON CONFLICT (user_id) DO UPDATE
    SET account_kind = EXCLUDED.account_kind,
        classified_by = EXCLUDED.classified_by,
        classified_at = pg_catalog.now(),
        reason        = EXCLUDED.reason,
        updated_at    = pg_catalog.now()
  RETURNING * INTO _row;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (_actor, 'account_classified', 'account_classification', _user_id::text,
          jsonb_build_object('account_kind', _kind, 'reason', _reason));

  RETURN _row;
END
$function$;

REVOKE ALL ON FUNCTION public.classify_account(uuid, public.account_kind, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.classify_account(uuid, public.account_kind, text) TO authenticated;

-- =========================================================================
-- PART 2A: support_messages — enforce trusted sender identity + role
-- =========================================================================
CREATE OR REPLACE FUNCTION public.support_messages_enforce_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _uid uuid := auth.uid();
  _is_staff boolean := false;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- Force sender_id to the authenticated caller (block spoofing).
  NEW.sender_id := _uid;

  _is_staff := public.has_role(_uid, 'admin'::public.app_role)
            OR public.has_role(_uid, 'moderator'::public.app_role);

  -- Force sender_role from real role, never from client-supplied value.
  IF _is_staff THEN
    NEW.sender_role := 'admin';
  ELSE
    NEW.sender_role := 'user';
  END IF;

  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS support_messages_enforce_identity_trg ON public.support_messages;
CREATE TRIGGER support_messages_enforce_identity_trg
BEFORE INSERT ON public.support_messages
FOR EACH ROW EXECUTE FUNCTION public.support_messages_enforce_identity();

-- =========================================================================
-- PART 2B: support_threads — restrict non-staff to safe self-service fields
-- Non-staff owners may only mutate: user_typing_at, user_unread_count,
-- updated_at. All other columns are staff-controlled.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.support_threads_restrict_owner_updates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _uid uuid := auth.uid();
  _is_staff boolean;
BEGIN
  IF _uid IS NULL THEN
    RETURN NEW; -- server/service paths (no JWT) bypass; RLS blocks anon anyway
  END IF;

  _is_staff := public.has_role(_uid, 'admin'::public.app_role)
            OR public.has_role(_uid, 'moderator'::public.app_role);

  IF _is_staff THEN
    RETURN NEW;
  END IF;

  -- Non-staff caller: pin every staff-controlled column to its old value.
  NEW.user_id            := OLD.user_id;
  NEW.subject            := OLD.subject;
  NEW.status             := OLD.status;
  NEW.last_message_at    := OLD.last_message_at;
  NEW.admin_typing_at    := OLD.admin_typing_at;
  NEW.admin_unread_count := OLD.admin_unread_count;
  NEW.is_pinned          := OLD.is_pinned;
  NEW.resolved_at        := OLD.resolved_at;
  NEW.created_at         := OLD.created_at;
  -- user_typing_at, user_unread_count, updated_at pass through.
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS support_threads_restrict_owner_updates_trg ON public.support_threads;
CREATE TRIGGER support_threads_restrict_owner_updates_trg
BEFORE UPDATE ON public.support_threads
FOR EACH ROW EXECUTE FUNCTION public.support_threads_restrict_owner_updates();
