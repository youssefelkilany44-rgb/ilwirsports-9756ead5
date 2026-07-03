
CREATE OR REPLACE FUNCTION public.update_venue_admin_flags_with_audit(
  p_venue_id uuid,
  p_featured boolean,
  p_verified boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_email text;
  v_before_featured boolean;
  v_before_verified boolean;
  v_new_featured boolean;
  v_new_verified boolean;
  v_changed text[] := ARRAY[]::text[];
  v_action text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF NOT public.has_role(v_actor, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  -- Lock the venue row to serialize concurrent admin edits.
  SELECT featured, verified
    INTO v_before_featured, v_before_verified
  FROM public.venues
  WHERE id = p_venue_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venue not found' USING ERRCODE = 'P0002';
  END IF;

  v_new_featured := COALESCE(p_featured, v_before_featured);
  v_new_verified := COALESCE(p_verified, v_before_verified);

  IF COALESCE(v_new_featured, false) IS DISTINCT FROM COALESCE(v_before_featured, false) THEN
    v_changed := array_append(v_changed, 'featured');
  END IF;
  IF COALESCE(v_new_verified, false) IS DISTINCT FROM COALESCE(v_before_verified, false) THEN
    v_changed := array_append(v_changed, 'verified');
  END IF;

  IF array_length(v_changed, 1) IS NULL THEN
    RETURN jsonb_build_object(
      'changed', false,
      'venue_id', p_venue_id,
      'before', jsonb_build_object('featured', COALESCE(v_before_featured,false), 'verified', COALESCE(v_before_verified,false)),
      'after',  jsonb_build_object('featured', COALESCE(v_before_featured,false), 'verified', COALESCE(v_before_verified,false))
    );
  END IF;

  v_action := CASE
    WHEN array_length(v_changed,1) = 2 THEN 'venue.flags_updated'
    WHEN v_changed[1] = 'featured' THEN 'venue.featured_updated'
    ELSE 'venue.verified_updated'
  END;

  UPDATE public.venues
     SET featured = v_new_featured,
         verified = v_new_verified
   WHERE id = p_venue_id;

  SELECT email INTO v_email FROM auth.users WHERE id = v_actor;

  INSERT INTO public.admin_audit_log (
    actor_id, actor_email, action, resource_type, resource_id,
    target_table, target_id, before, after, metadata
  ) VALUES (
    v_actor, v_email, v_action, 'venues', p_venue_id::text,
    'venues', p_venue_id::text,
    jsonb_build_object('featured', COALESCE(v_before_featured,false), 'verified', COALESCE(v_before_verified,false)),
    jsonb_build_object('featured', v_new_featured, 'verified', v_new_verified),
    jsonb_build_object(
      'surface','admin/venues',
      'before', jsonb_build_object('featured', COALESCE(v_before_featured,false), 'verified', COALESCE(v_before_verified,false)),
      'after',  jsonb_build_object('featured', v_new_featured, 'verified', v_new_verified),
      'changed', to_jsonb(v_changed)
    )
  );

  RETURN jsonb_build_object(
    'changed', true,
    'venue_id', p_venue_id,
    'action', v_action,
    'changed_fields', to_jsonb(v_changed),
    'before', jsonb_build_object('featured', COALESCE(v_before_featured,false), 'verified', COALESCE(v_before_verified,false)),
    'after',  jsonb_build_object('featured', v_new_featured, 'verified', v_new_verified)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_venue_admin_flags_with_audit(uuid, boolean, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_venue_admin_flags_with_audit(uuid, boolean, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_venue_admin_flags_with_audit(uuid, boolean, boolean) TO authenticated;
