
CREATE TABLE IF NOT EXISTS public.product_ai_drafts (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  snapshot JSONB NOT NULL,
  note TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_ai_drafts_product_created_idx
  ON public.product_ai_drafts (product_id, created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.product_ai_drafts TO authenticated;
GRANT ALL ON public.product_ai_drafts TO service_role;

ALTER TABLE public.product_ai_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view product ai drafts"
  ON public.product_ai_drafts FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert product ai drafts"
  ON public.product_ai_drafts FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete product ai drafts"
  ON public.product_ai_drafts FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
