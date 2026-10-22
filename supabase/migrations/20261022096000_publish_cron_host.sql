-- Spec 022 AD T104 — keep generated product articles out of public search when
-- their linked product is actually deleted. The BEFORE DELETE trigger executes
-- inside the delete transaction: an RPC refusal or a later FK failure rolls the
-- article status change back with the product delete.
-- Forward-only. No production application is part of this source task.

SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.draft_auto_product_article_before_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.articles
     SET status = 'draft'
   WHERE product_id = OLD.id
     AND status IN ('published', 'scheduled')
     AND metadata -> 'auto' = 'true'::jsonb;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.draft_auto_product_article_before_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS products_draft_auto_article_before_delete ON public.products;
CREATE TRIGGER products_draft_auto_article_before_delete
  BEFORE DELETE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.draft_auto_product_article_before_delete();
