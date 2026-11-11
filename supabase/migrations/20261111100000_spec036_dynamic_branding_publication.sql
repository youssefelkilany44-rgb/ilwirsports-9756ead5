-- Spec 036 A50/A51: atomic publication, immutable content-addressed paths
-- Forward-only; staging/lock review required before any production DDL.
-- The publisher MUST have an authenticated admin role; an upload alone does not publish.
SET lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.branding_social_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot text NOT NULL CHECK (slot IN ('global_wide','global_portrait','play_wide','play_portrait')),
  version_hash text NOT NULL CHECK (version_hash ~ '^[0-9a-f]{16}$'),
  storage_path text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type = 'image/jpeg'),
  width integer NOT NULL CHECK (width IN (1200,1080)),
  height integer NOT NULL CHECK (height IN (630,1920)),
  active boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branding_social_slot_dimensions CHECK (
    ((slot IN ('global_wide','play_wide')) AND width=1200 AND height=630)
    OR ((slot IN ('global_portrait','play_portrait')) AND width=1080 AND height=1920)
  ),
  CONSTRAINT branding_social_content_address CHECK (
    storage_path = 'social/' || slot || '/' || version_hash || '.jpg'
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS branding_social_active_per_slot
  ON public.branding_social_assets(slot) WHERE active = true;
CREATE UNIQUE INDEX IF NOT EXISTS branding_social_unique_version
  ON public.branding_social_assets(slot, version_hash);
-- branding_assets_one_active already exists on the production icon ledger.

ALTER TABLE public.branding_social_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.branding_social_assets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.branding_social_assets TO authenticated;
-- Also safe when a release runner replays this forward-only migration after
-- an out-of-band production install. Never drop existing policies.
DO $policy$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='branding_social_assets'
      AND policyname='branding_social_read_admin'
  ) THEN
    CREATE POLICY branding_social_read_admin ON public.branding_social_assets
      FOR SELECT TO authenticated
      USING (public.has_role(auth.uid(), 'admin'::public.app_role));
  END IF;
END;
$policy$;

-- Every publication and rollback is independently attributable.
CREATE TABLE IF NOT EXISTS public.branding_publication_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot text NOT NULL CHECK (slot IN (
    'icon','global_wide','global_portrait','play_wide','play_portrait'
  )),
  action text NOT NULL CHECK (action IN (
    'publish_icon','publish_social','restore_icon','restore_social'
  )),
  previous_asset_id uuid,
  current_asset_id uuid NOT NULL,
  actor uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.branding_publication_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.branding_publication_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.branding_publication_audit TO authenticated;
DO $policy$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='branding_publication_audit'
      AND policyname='branding_audit_read_admin'
  ) THEN
    CREATE POLICY branding_audit_read_admin ON public.branding_publication_audit
      FOR SELECT TO authenticated
      USING (public.has_role(auth.uid(), 'admin'::public.app_role));
  END IF;
END;
$policy$;

CREATE OR REPLACE FUNCTION public.publish_branding_icon(
  p_version_hash text, p_master_icon_path text, p_generated_paths jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
  v_previous uuid;
  v_name text;
  v_path text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE='42501';
  END IF;
  IF p_version_hash !~ '^[0-9a-f]{16}$' OR
     p_master_icon_path <> 'sets/'||p_version_hash||'/master.png' OR
     jsonb_typeof(p_generated_paths) <> 'object' OR
     NOT (p_generated_paths ? 'icon-192.png' AND p_generated_paths ? 'icon-512.png'
          AND p_generated_paths ? 'icon-maskable-512.png' AND p_generated_paths ? 'apple-touch-180.png'
          AND p_generated_paths ? 'favicon-16.png' AND p_generated_paths ? 'favicon-32.png') THEN
    RAISE EXCEPTION 'Invalid versioned icon set' USING ERRCODE='22023';
  END IF;
  FOR v_name, v_path IN SELECT key, value FROM jsonb_each_text(p_generated_paths) LOOP
    IF v_name !~ '^[a-z0-9-]+[.]png$' OR
       v_path <> 'sets/'||p_version_hash||'/'||v_name THEN
      RAISE EXCEPTION 'Invalid content addressed path' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id='branding' AND name=p_master_icon_path
  ) OR EXISTS (
    SELECT 1 FROM jsonb_each_text(p_generated_paths) AS assets(filename, path)
    WHERE NOT EXISTS (
      SELECT 1 FROM storage.objects
      WHERE bucket_id='branding' AND name=assets.path
    )
  ) THEN
    RAISE EXCEPTION 'Uploaded icon files not found' USING ERRCODE='22023';
  END IF;
  -- Both updates participate in one short transaction. A failed insert
  -- automatically rolls the old active state back.
  SELECT id INTO v_previous FROM public.branding_assets WHERE active=true;
  UPDATE public.branding_assets SET active=false WHERE active=true;
  INSERT INTO public.branding_assets
    (version_hash,master_icon_path,generated_paths,active,created_by)
  VALUES (p_version_hash,p_master_icon_path,p_generated_paths,true,auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.branding_publication_audit
    (slot,action,previous_asset_id,current_asset_id,actor)
  VALUES ('icon','publish_icon',v_previous,v_id,auth.uid());
  RETURN v_id;
END
$function$;

CREATE OR REPLACE FUNCTION public.publish_branding_social_asset(
  p_slot text, p_version_hash text, p_storage_path text,
  p_width integer, p_height integer, p_mime_type text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
  v_previous uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE='42501';
  END IF;
  IF p_slot NOT IN ('global_wide','global_portrait','play_wide','play_portrait') OR
     p_version_hash !~ '^[0-9a-f]{16}$' OR
     p_storage_path <> 'social/'||p_slot||'/'||p_version_hash||'.jpg' OR
     p_mime_type <> 'image/jpeg' OR
     NOT ((p_slot LIKE '%_wide' AND p_width=1200 AND p_height=630) OR
          (p_slot LIKE '%_portrait' AND p_width=1080 AND p_height=1920)) THEN
    RAISE EXCEPTION 'Invalid social publication' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id='branding' AND name=p_storage_path
  ) THEN
    RAISE EXCEPTION 'Uploaded social image not found' USING ERRCODE='22023';
  END IF;
  SELECT id INTO v_previous FROM public.branding_social_assets
    WHERE slot=p_slot AND active=true;
  UPDATE public.branding_social_assets SET active=false
    WHERE slot=p_slot AND active=true;
  INSERT INTO public.branding_social_assets
    (slot,version_hash,storage_path,mime_type,width,height,created_by,active)
  VALUES (p_slot,p_version_hash,p_storage_path,p_mime_type,p_width,p_height,auth.uid(),true)
  ON CONFLICT (slot,version_hash) DO UPDATE SET active=true
  RETURNING id INTO v_id;
  INSERT INTO public.branding_publication_audit
    (slot,action,previous_asset_id,current_asset_id,actor)
  VALUES (p_slot,'publish_social',v_previous,v_id,auth.uid());
  RETURN v_id;
END
$function$;

-- Restore any earlier, persisted icon version without uploading new bytes.
CREATE OR REPLACE FUNCTION public.restore_branding_icon(p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_exists boolean;
  v_previous uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE='42501';
  END IF;
  SELECT EXISTS(SELECT 1 FROM public.branding_assets WHERE id=p_id)
    INTO v_exists;
  IF NOT v_exists THEN RAISE EXCEPTION 'No previous icon' USING ERRCODE='22023'; END IF;
  SELECT id INTO v_previous FROM public.branding_assets WHERE active=true;
  UPDATE public.branding_assets SET active=false WHERE active=true;
  UPDATE public.branding_assets SET active=true WHERE id=p_id;
  INSERT INTO public.branding_publication_audit
    (slot,action,previous_asset_id,current_asset_id,actor)
  VALUES ('icon','restore_icon',v_previous,p_id,auth.uid());
  RETURN p_id;
END
$function$;

-- Roll back to any older independently validated published social asset.
CREATE OR REPLACE FUNCTION public.restore_branding_social_asset(p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_slot text;
  v_previous uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE='42501';
  END IF;
  SELECT slot INTO v_slot FROM public.branding_social_assets WHERE id=p_id FOR UPDATE;
  IF v_slot IS NULL THEN RAISE EXCEPTION 'No previous asset' USING ERRCODE='22023'; END IF;
  SELECT id INTO v_previous FROM public.branding_social_assets WHERE slot=v_slot AND active=true;
  UPDATE public.branding_social_assets SET active=false WHERE slot=v_slot AND active=true;
  UPDATE public.branding_social_assets SET active=true WHERE id=p_id;
  INSERT INTO public.branding_publication_audit
    (slot,action,previous_asset_id,current_asset_id,actor)
  VALUES (v_slot,'restore_social',v_previous,p_id,auth.uid());
  RETURN p_id;
END
$function$;

REVOKE ALL ON FUNCTION public.publish_branding_icon(text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_branding_social_asset(text,text,text,integer,integer,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.restore_branding_icon(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.restore_branding_social_asset(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.publish_branding_icon(text,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_branding_social_asset(text,text,text,integer,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_branding_icon(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_branding_social_asset(uuid) TO authenticated;
