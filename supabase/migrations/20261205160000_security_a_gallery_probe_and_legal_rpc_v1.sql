-- Security batch A (idempotent). Apply via the Lovable SQL editor; Lovable does not auto-apply migrations.
-- 1. Gallery visibility predicates were SECURITY DEFINER and executable by any signed-in
--    user with an arbitrary _user_id, so a caller could probe who can see which album/item.
--    A caller may now only ask about itself; service_role keeps full use. RLS policies pass
--    auth.uid(), so their behaviour is unchanged.
-- 2. Legal acceptance was written straight to profiles_private from the browser. Direct
--    changes to the acceptance columns are now rejected for signed-in users; the only write
--    path is record_legal_acceptance(), which stamps the server clock.

CREATE OR REPLACE FUNCTION public.can_view_gallery_album(_album_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gallery_albums ga
    WHERE ga.id = _album_id
      AND (auth.role() = 'service_role' OR _user_id IS NOT DISTINCT FROM auth.uid())
      AND (
        ga.created_by = _user_id
        OR public.has_role(_user_id, 'admin'::public.app_role)
        OR public.has_role(_user_id, 'super_admin'::public.app_role)
        OR (
          ga.deleted_at IS NULL
          AND ga.hidden_at IS NULL
          AND ga.archived_at IS NULL
          AND (
            ga.visibility IN ('public'::public.album_visibility, 'link_access'::public.album_visibility)
            OR ga.is_public = true
            OR (ga.session_id IS NOT NULL AND public.can_view_session(ga.session_id, _user_id))
            OR (
              ga.club_id IS NOT NULL
              AND EXISTS (
                SELECT 1
                FROM public.club_members cm
                WHERE cm.club_id = ga.club_id
                  AND cm.user_id = _user_id
              )
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_gallery_item(_item_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gallery_items gi
    WHERE gi.id = _item_id
      AND (auth.role() = 'service_role' OR _user_id IS NOT DISTINCT FROM auth.uid())
      AND public.can_view_gallery_album(gi.album_id, _user_id)
  );
$$;

GRANT EXECUTE ON FUNCTION public.can_view_gallery_album(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_gallery_item(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_legal_acceptance(
  p_terms_version text DEFAULT NULL,
  p_privacy_version text DEFAULT NULL,
  p_guidelines_version text DEFAULT NULL,
  p_ip text DEFAULT NULL,
  p_region text DEFAULT NULL,
  p_language text DEFAULT NULL,
  p_device text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  PERFORM set_config('app.legal_acceptance_rpc', '1', true);
  UPDATE public.profiles_private SET
    legal_accepted_ip = p_ip,
    legal_accepted_region = p_region,
    legal_accepted_language = p_language,
    legal_accepted_device = p_device,
    terms_version_accepted = COALESCE(left(p_terms_version, 64), terms_version_accepted),
    terms_accepted_at = CASE WHEN p_terms_version IS NOT NULL THEN now() ELSE terms_accepted_at END,
    privacy_version_accepted = COALESCE(left(p_privacy_version, 64), privacy_version_accepted),
    privacy_accepted_at = CASE WHEN p_privacy_version IS NOT NULL THEN now() ELSE privacy_accepted_at END,
    guidelines_version_accepted = COALESCE(left(p_guidelines_version, 64), guidelines_version_accepted),
    guidelines_accepted_at = CASE WHEN p_guidelines_version IS NOT NULL THEN now() ELSE guidelines_accepted_at END
  WHERE id = v_uid;
END;
$$;
REVOKE ALL ON FUNCTION public.record_legal_acceptance(text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_legal_acceptance(text, text, text, text, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_legal_acceptance_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' OR auth.uid() IS NULL
     OR COALESCE(current_setting('app.legal_acceptance_rpc', true), '') = '1' THEN
    RETURN NEW;
  END IF;
  IF (NEW.terms_version_accepted, NEW.terms_accepted_at,
      NEW.privacy_version_accepted, NEW.privacy_accepted_at,
      NEW.guidelines_version_accepted, NEW.guidelines_accepted_at,
      NEW.legal_accepted_ip, NEW.legal_accepted_region,
      NEW.legal_accepted_language, NEW.legal_accepted_device)
     IS DISTINCT FROM
     (OLD.terms_version_accepted, OLD.terms_accepted_at,
      OLD.privacy_version_accepted, OLD.privacy_accepted_at,
      OLD.guidelines_version_accepted, OLD.guidelines_accepted_at,
      OLD.legal_accepted_ip, OLD.legal_accepted_region,
      OLD.legal_accepted_language, OLD.legal_accepted_device) THEN
    RAISE EXCEPTION 'legal_acceptance_requires_rpc' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_legal_acceptance_columns ON public.profiles_private;
CREATE TRIGGER trg_guard_legal_acceptance_columns
  BEFORE UPDATE ON public.profiles_private
  FOR EACH ROW EXECUTE FUNCTION public.guard_legal_acceptance_columns();
