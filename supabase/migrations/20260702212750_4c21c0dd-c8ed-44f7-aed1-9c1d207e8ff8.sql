
CREATE OR REPLACE FUNCTION public.open_or_reuse_support_thread(_user_id uuid)
RETURNS TABLE(thread_id uuid, created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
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

REVOKE ALL ON FUNCTION public.open_or_reuse_support_thread(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.open_or_reuse_support_thread(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.classify_account(uuid, public.account_kind, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.classify_account(uuid, public.account_kind, text) TO authenticated;

REVOKE INSERT, UPDATE, DELETE ON public.account_classifications FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.support_threads FROM anon;

CREATE OR REPLACE FUNCTION public.auto_classify_new_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE id = NEW.id) THEN
    INSERT INTO public.account_classifications (user_id, account_kind, reason)
    VALUES (NEW.id, 'real', 'auto: normal signup')
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_classify_new_profile ON public.profiles;
CREATE TRIGGER trg_auto_classify_new_profile
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.auto_classify_new_profile();

-- Backfill only profiles whose auth.users row still exists.
INSERT INTO public.account_classifications (user_id, account_kind, reason)
SELECT p.id, 'needs_classification', 'backfill: pre-existing unclassified account'
FROM public.profiles p
JOIN auth.users u ON u.id = p.id
LEFT JOIN public.account_classifications c ON c.user_id = p.id
WHERE c.user_id IS NULL
ON CONFLICT (user_id) DO NOTHING;
