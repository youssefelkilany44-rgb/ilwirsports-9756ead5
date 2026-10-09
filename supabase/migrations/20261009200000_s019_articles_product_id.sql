-- Spec 019 / FR-019-06 / T201 — a stable product <-> article link.
--
-- Before this, the only link between a store product and its article was a
-- `body_md ILIKE '%/product/<slug>%'` match, which breaks the moment the slug
-- is renamed (slug renames are archived into session_slug_aliases for sessions,
-- but products have no equivalent).
--
-- This adds a real FK plus a unique partial index (one auto-article per product),
-- and backfills the existing store article(s) by the old ILIKE rule.
--
-- `articles.metadata` is added only because it is genuinely absent from the live
-- schema (verified against src/integrations/supabase/types.ts on 2026-10-10);
-- it carries `metadata.auto` so the publish pipeline never overwrites an article
-- the owner edited by hand.
--
-- Idempotent and forward-only. Grants nothing.
--
-- ROLLBACK: ALTER TABLE public.articles DROP COLUMN IF EXISTS product_id;
--           ALTER TABLE public.articles DROP COLUMN IF EXISTS metadata;

SET lock_timeout = '8s';

-- 1. The link column.
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS product_id uuid;

-- 2. The FK, added separately so a re-run does not duplicate it.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'articles_product_id_fkey'
      AND conrelid = 'public.articles'::regclass
  ) THEN
    ALTER TABLE public.articles
      ADD CONSTRAINT articles_product_id_fkey
      FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;
  END IF;
END
$$;

-- 3. One auto-article per product. PARTIAL, so many articles may keep product_id NULL.
CREATE UNIQUE INDEX IF NOT EXISTS articles_product_id_key
  ON public.articles (product_id)
  WHERE product_id IS NOT NULL;

-- 4. `metadata.auto` (and `seo_locked` for products) need a home.
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 5. Backfill by the OLD rule: a store article that links to /product/<slug>.
--    Only where product_id is still null, so a re-run changes nothing.
UPDATE public.articles a
   SET product_id = p.id
  FROM public.products p
 WHERE a.product_id IS NULL
   AND a.sport_slug = 'store'
   AND a.body_md LIKE '%/product/' || p.slug || '%';
