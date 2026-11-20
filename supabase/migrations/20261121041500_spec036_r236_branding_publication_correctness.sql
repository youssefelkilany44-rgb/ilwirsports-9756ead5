-- Spec 036 R236: restore public metadata read and reversible publication controls.
-- Public browsers read only the safe server projection, never this private table.
-- The social table was created before its service-role SELECT grant was added.
SET lock_timeout = '8s';
GRANT SELECT ON TABLE public.branding_social_assets TO service_role;

-- Clearing a publication keeps immutable storage and the historic record for restore.
ALTER TABLE public.branding_publication_audit
  DROP CONSTRAINT IF EXISTS branding_publication_audit_action_check;
ALTER TABLE public.branding_publication_audit
  ADD CONSTRAINT branding_publication_audit_action_check
  CHECK (action IN ('publish_icon','publish_social','restore_icon','restore_social',
                   'clear_icon','clear_social'));

CREATE OR REPLACE FUNCTION public.clear_branding_social_asset(p_slot text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_previous uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE='42501';
  END IF;
  IF p_slot IS NULL OR p_slot NOT IN ('global_wide','global_portrait','play_wide','play_portrait') THEN
    RAISE EXCEPTION 'Invalid social slot' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('branding:'||split_part(p_slot,'_',1)));
  SELECT id INTO v_previous FROM public.branding_social_assets
    WHERE slot=p_slot AND active=true FOR UPDATE;
  IF v_previous IS NULL THEN RETURN NULL; END IF;
  UPDATE public.branding_social_assets SET active=false WHERE id=v_previous;
  INSERT INTO public.branding_publication_audit
    (slot,action,previous_asset_id,current_asset_id,actor)
  VALUES (p_slot,'clear_social',v_previous,v_previous,auth.uid());
  RETURN v_previous;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_branding_icon()
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_previous uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('branding:icon'));
  SELECT id INTO v_previous FROM public.branding_assets
    WHERE active=true ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF v_previous IS NULL THEN RETURN NULL; END IF;
  UPDATE public.branding_assets SET active=false WHERE id=v_previous;
  INSERT INTO public.branding_publication_audit
    (slot,action,previous_asset_id,current_asset_id,actor)
  VALUES ('icon','clear_icon',v_previous,v_previous,auth.uid());
  RETURN v_previous;
END;
$$;

-- The two formats are alternative active choices within each context; a saved
-- version remains available in history, but only one is selected at a time.
CREATE OR REPLACE FUNCTION public.publish_branding_social_asset(
  p_slot text, p_version_hash text, p_storage_path text,
  p_width integer, p_height integer, p_mime_type text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_id uuid; v_previous uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE='42501';
  END IF;
  IF p_slot IS NULL OR p_slot NOT IN ('global_wide','global_portrait','play_wide','play_portrait') OR
     p_version_hash !~ '^[0-9a-f]{16}$' OR
     p_storage_path <> 'social/'||p_slot||'/'||p_version_hash||'.jpg' OR
     p_mime_type <> 'image/jpeg' OR
     NOT ((p_slot LIKE '%_wide' AND p_width=1200 AND p_height=630) OR
          (p_slot LIKE '%_portrait' AND p_width=1080 AND p_height=1920)) THEN
    RAISE EXCEPTION 'Invalid social publication' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects
                 WHERE bucket_id='branding' AND name=p_storage_path) THEN
    RAISE EXCEPTION 'Uploaded social image not found' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('branding:'||split_part(p_slot,'_',1)));
  SELECT id INTO v_previous FROM public.branding_social_assets
    WHERE slot=p_slot AND active=true;
  UPDATE public.branding_social_assets SET active=false
    WHERE split_part(slot,'_',1)=split_part(p_slot,'_',1) AND active=true;
  INSERT INTO public.branding_social_assets
    (slot,version_hash,storage_path,mime_type,width,height,created_by,active)
  VALUES (p_slot,p_version_hash,p_storage_path,p_mime_type,p_width,p_height,auth.uid(),true)
  ON CONFLICT (slot,version_hash) DO UPDATE SET active=true
  RETURNING id INTO v_id;
  INSERT INTO public.branding_publication_audit
    (slot,action,previous_asset_id,current_asset_id,actor)
  VALUES (p_slot,'publish_social',v_previous,v_id,auth.uid());
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_branding_social_asset(p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_slot text; v_previous uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE='42501';
  END IF;
  SELECT slot INTO v_slot FROM public.branding_social_assets WHERE id=p_id;
  IF v_slot IS NULL THEN RAISE EXCEPTION 'No previous asset' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('branding:'||split_part(v_slot,'_',1)));
  SELECT id INTO v_previous FROM public.branding_social_assets
    WHERE slot=v_slot AND active=true;
  UPDATE public.branding_social_assets SET active=false
    WHERE split_part(slot,'_',1)=split_part(v_slot,'_',1) AND active=true;
  UPDATE public.branding_social_assets SET active=true WHERE id=p_id;
  INSERT INTO public.branding_publication_audit
    (slot,action,previous_asset_id,current_asset_id,actor)
  VALUES (v_slot,'restore_social',v_previous,p_id,auth.uid());
  RETURN p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_branding_social_asset(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clear_branding_icon() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_branding_social_asset(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_branding_icon() TO authenticated;
-- Existing publish/restore functions retain their admin checks and grants.

-- Reconcile pre-R236 dual-format rows deterministically. The most recently
-- published format becomes the sole active choice in that destination. Older
-- immutable objects and version rows remain untouched and restorable.
-- This is a one-time data reconciliation, not an admin "delete" action.
WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY split_part(slot,'_',1)
           ORDER BY created_at DESC, id DESC
         ) AS slot_rank
  FROM public.branding_social_assets
  WHERE active = true
)
UPDATE public.branding_social_assets AS asset
SET active = false
FROM ranked
WHERE asset.id = ranked.id AND ranked.slot_rank > 1;
