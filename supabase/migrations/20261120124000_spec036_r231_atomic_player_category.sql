-- Spec036 R231: one authoritative, race-safe category choice when joining.
-- The session join RPC remains the only authority for men/women admission.
-- The former read-then-update from the inline sheet could race, and an RPC
-- read outage could lead to a write attempt without verifying existing data.
--
-- This SECURITY DEFINER function accepts NO caller-supplied user ID; auth.uid()
-- is the only row scope. UPDATE ... gender IS NULL is a single atomic statement,
-- so competing category choices cannot both overwrite a previously set value.
CREATE OR REPLACE FUNCTION public.set_my_player_category_once(p_category text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN 'unauthorized';
  END IF;
  IF p_category IS NULL OR p_category NOT IN ('male','female') THEN
    RETURN 'invalid_category';
  END IF;
  UPDATE public.profiles
     SET gender = p_category
   WHERE id = v_user_id AND gender IS NULL;
  IF FOUND THEN
    RETURN 'saved';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user_id) THEN
    RETURN 'already_set';
  END IF;
  RETURN 'profile_missing';
END;
$function$;

-- SECURITY DEFINER requires an explicit allow-list. Never expose to
-- anonymous users or the inherited PUBLIC function EXECUTE grant.
REVOKE ALL ON FUNCTION public.set_my_player_category_once(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_my_player_category_once(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_my_player_category_once(text) TO authenticated;
COMMENT ON FUNCTION public.set_my_player_category_once(text) IS
  'Spec036 R231: atomic set-once player category, bound to auth.uid(); status only; never a join or payment approval.';
