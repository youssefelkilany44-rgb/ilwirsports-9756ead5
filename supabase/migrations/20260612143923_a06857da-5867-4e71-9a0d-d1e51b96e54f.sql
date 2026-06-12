-- Add WhatsApp order number to the existing singleton store_deployment row.
ALTER TABLE public.store_deployment
  ADD COLUMN IF NOT EXISTS whatsapp_order_number text;

-- Validate E.164-ish format when set (non-empty, leading +, 8-16 digits).
ALTER TABLE public.store_deployment
  DROP CONSTRAINT IF EXISTS store_deployment_whatsapp_format_chk;
ALTER TABLE public.store_deployment
  ADD CONSTRAINT store_deployment_whatsapp_format_chk
  CHECK (whatsapp_order_number IS NULL OR whatsapp_order_number ~ '^\+[0-9]{8,16}$');

-- Seed the initial number on the existing singleton row.
UPDATE public.store_deployment
   SET whatsapp_order_number = COALESCE(whatsapp_order_number, '+60179242617')
 WHERE id = true;

-- Admin-only write policy (existing SELECT policy already covers reads for everyone).
DROP POLICY IF EXISTS "deployment admin update" ON public.store_deployment;
CREATE POLICY "deployment admin update"
  ON public.store_deployment
  FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Ensure authenticated role can issue the UPDATE (SELECT/ALL grants already present from prior migrations).
GRANT UPDATE (whatsapp_order_number, active_version_id, updated_by, updated_at) ON public.store_deployment TO authenticated;
GRANT ALL ON public.store_deployment TO service_role;