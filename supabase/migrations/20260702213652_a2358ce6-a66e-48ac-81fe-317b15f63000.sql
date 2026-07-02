
-- 1) Harden search_path on our SECURITY DEFINER functions (empty + fully qualified).
CREATE OR REPLACE FUNCTION public.open_or_reuse_support_thread(_user_id uuid)
RETURNS TABLE(thread_id uuid, created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE _inserted_id uuid; _existing_id uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::public.app_role)
       OR public.has_role(auth.uid(), 'moderator'::public.app_role)) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.support_threads (user_id) VALUES (_user_id)
  ON CONFLICT (user_id) DO NOTHING RETURNING id INTO _inserted_id;
  IF _inserted_id IS NOT NULL THEN
    thread_id := _inserted_id; created := true; RETURN NEXT; RETURN;
  END IF;
  SELECT id INTO _existing_id FROM public.support_threads WHERE user_id = _user_id;
  thread_id := _existing_id; created := false; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.auto_classify_new_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE id = NEW.id) THEN
    INSERT INTO public.account_classifications (user_id, account_kind, reason)
    VALUES (NEW.id, 'real'::public.account_kind, 'auto: normal signup')
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- 2) Add profiles.id → auth.users(id) FK, NOT VALID so existing legacy test-fixture
--    rows are preserved but no new orphaned profile can be inserted going forward.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_id_auth_users_fkey' AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_id_auth_users_fkey
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

-- 3) Staff-only profile-integrity report — surfaces legacy orphaned profile rows
--    without exposing PII beyond what staff already see in the directory.
CREATE OR REPLACE FUNCTION public.get_profile_integrity_report()
RETURNS TABLE(
  profile_id uuid,
  created_at timestamptz,
  has_auth_identity boolean,
  account_kind public.account_kind,
  related_sessions int,
  related_participations int,
  related_support_threads int
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::public.app_role)
       OR public.has_role(auth.uid(), 'moderator'::public.app_role)) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT
      p.id,
      p.created_at,
      (u.id IS NOT NULL) AS has_auth_identity,
      c.account_kind,
      (SELECT count(*)::int FROM public.sessions s WHERE s.host_id = p.id),
      (SELECT count(*)::int FROM public.session_participants sp WHERE sp.user_id = p.id),
      (SELECT count(*)::int FROM public.support_threads t WHERE t.user_id = p.id)
    FROM public.profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    LEFT JOIN public.account_classifications c ON c.user_id = p.id
    WHERE u.id IS NULL
    ORDER BY p.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_profile_integrity_report() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_profile_integrity_report() TO authenticated;

-- 4) Narrow, audited cleanup: delete an empty staff-opened support shell only.
--    Refuses if any message exists or the thread has any player-visible activity.
CREATE OR REPLACE FUNCTION public.delete_empty_staff_support_thread(_thread_id uuid, _reason text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE _msg_count int; _thread_row public.support_threads;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF _reason IS NULL OR length(trim(_reason)) < 8 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _thread_row FROM public.support_threads WHERE id = _thread_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT count(*) INTO _msg_count FROM public.support_messages WHERE thread_id = _thread_id;
  IF _msg_count > 0 THEN
    RAISE EXCEPTION 'thread_has_messages' USING ERRCODE = '55000';
  END IF;
  IF _thread_row.last_message_at IS DISTINCT FROM _thread_row.created_at THEN
    RAISE EXCEPTION 'thread_has_activity' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.admin_audit_log
    (actor_id, actor_email, action, resource_type, resource_id, metadata)
  VALUES
    (auth.uid(), NULL, 'support_thread_empty_shell_deleted', 'support_thread', _thread_id,
     jsonb_build_object('target_user_id', _thread_row.user_id, 'reason', _reason));

  DELETE FROM public.support_threads WHERE id = _thread_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_empty_staff_support_thread(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_empty_staff_support_thread(uuid, text) TO authenticated;
