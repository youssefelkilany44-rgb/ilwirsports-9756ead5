-- Spec036 R238: allow new portrait 4:5 output (1080x1350) while existing 9:16
-- content-addressed uploads remain published and restorable, never rewritten.
-- R236 protected permissions, role checks, transaction locks and audit remain.
SET lock_timeout = '8s';

-- An old column-level CHECK also rejects 1350 before the RPC can run.
-- Keep 1920 valid for immutable historic files and rollback; never rewrite them.
ALTER TABLE public.branding_social_assets
  DROP CONSTRAINT IF EXISTS branding_social_assets_height_check,
  DROP CONSTRAINT IF EXISTS branding_social_slot_dimensions;

ALTER TABLE public.branding_social_assets
  ADD CONSTRAINT branding_social_assets_height_check
    CHECK (height IN (630,1350,1920)),
  ADD CONSTRAINT branding_social_slot_dimensions CHECK (
    ((slot IN ('global_wide','play_wide')) AND width=1200 AND height=630)
    OR ((slot IN ('global_portrait','play_portrait')) AND width=1080 AND height IN (1350,1920))
  );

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
  IF p_slot IS NULL OR p_version_hash IS NULL OR p_storage_path IS NULL OR p_mime_type IS NULL OR p_width IS NULL OR p_height IS NULL OR p_slot NOT IN ('global_wide','global_portrait','play_wide','play_portrait') OR
     p_version_hash !~ '^[0-9a-f]{16}$' OR
     p_storage_path <> 'social/'||p_slot||'/'||p_version_hash||'.jpg' OR
     p_mime_type <> 'image/jpeg' OR
     NOT ((p_slot LIKE '%_wide' AND p_width=1200 AND p_height=630) OR
          (p_slot LIKE '%_portrait' AND p_width=1080 AND p_height IN (1350,1920))) THEN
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

REVOKE ALL ON FUNCTION public.publish_branding_social_asset(text,text,text,integer,integer,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_branding_social_asset(text,text,text,integer,integer,text)
  TO authenticated;
