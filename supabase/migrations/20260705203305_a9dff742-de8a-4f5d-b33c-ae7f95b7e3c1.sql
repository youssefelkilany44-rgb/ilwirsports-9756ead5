CREATE TABLE public.product_seo_drafts (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  faq jsonb,
  pillars jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_seo_drafts TO authenticated;
GRANT ALL ON public.product_seo_drafts TO service_role;
ALTER TABLE public.product_seo_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read drafts" ON public.product_seo_drafts
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can write drafts" ON public.product_seo_drafts
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));