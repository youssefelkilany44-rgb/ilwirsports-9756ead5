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

-- 5. Backfill by the OLD rule (a store article that links to /product/<slug>),
--    made safe for the unique index above. Phase C review found two hazards in
--    the first draft, which used `body_md LIKE '%/product/' || slug || '%'`:
--      (a) it is a PREFIX match: an article linking /product/signal-jersey-pro
--          also matched the product `signal-jersey`;
--      (b) the unique index is created BEFORE this UPDATE, so any product
--          claimed by two articles raised 23505 and aborted the whole migration.
--    Now: the slug must end at a non-slug character or end of text, and only a
--    pair that is unambiguous in BOTH directions is written. Anything ambiguous
--    is left NULL for the publish pipeline or a human to link. Only rows that
--    are still NULL are touched, so a re-run changes nothing.
WITH m AS (
  SELECT a.id AS article_id, p.id AS product_id
    FROM public.articles a
    JOIN public.products p
      ON a.sport_slug = 'store'
     AND a.product_id IS NULL
     AND a.body_md ~ ('/product/'
                      || regexp_replace(p.slug, '([^A-Za-z0-9])', '\\\1', 'g')
                      || '([^A-Za-z0-9_-]|$)')
),
u AS (
  SELECT m.article_id, m.product_id
    FROM m
   WHERE m.article_id IN (SELECT article_id FROM m GROUP BY article_id HAVING count(*) = 1)
     AND m.product_id IN (SELECT product_id FROM m GROUP BY product_id HAVING count(*) = 1)
     AND NOT EXISTS (SELECT 1 FROM public.articles x WHERE x.product_id = m.product_id)
)
UPDATE public.articles a
   SET product_id = u.product_id
  FROM u
 WHERE a.id = u.article_id;
