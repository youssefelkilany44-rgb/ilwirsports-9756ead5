ALTER TABLE public.products ADD COLUMN IF NOT EXISTS unlock_level integer;
CREATE INDEX IF NOT EXISTS idx_products_unlock_level ON public.products(unlock_level) WHERE unlock_level IS NOT NULL;