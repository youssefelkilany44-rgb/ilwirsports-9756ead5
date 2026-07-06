-- Additive: real "was" price for honest SALE badge/strikethrough.
-- Null = no sale. Never fake it — must be > current price to render.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS compare_at_price_cents integer;