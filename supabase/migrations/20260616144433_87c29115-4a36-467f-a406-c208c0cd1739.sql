-- 1) Gallery albums: align row visibility with item-level visibility, plus admin read
DROP POLICY IF EXISTS "Gallery albums visible per album rules" ON public.gallery_albums;
CREATE POLICY "Gallery albums visible per album rules"
  ON public.gallery_albums
  FOR SELECT
  TO authenticated
  USING (
    public.can_view_gallery_album(id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

-- 2) chat-media bucket: add explicit SELECT policies matching the two write layouts
--    (a) {userId}/...           — folder[1] = uploader
--    (b) {threadOrSession}/{userId}/... — folder[2] = uploader
DROP POLICY IF EXISTS "chat-media owner read v1" ON storage.objects;
CREATE POLICY "chat-media owner read v1"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND (auth.uid())::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "chat-media owner read v2" ON storage.objects;
CREATE POLICY "chat-media owner read v2"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND (auth.uid())::text = (storage.foldername(name))[2]
  );

-- 3) Lock down search_path on the only flagged function
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END
$function$;