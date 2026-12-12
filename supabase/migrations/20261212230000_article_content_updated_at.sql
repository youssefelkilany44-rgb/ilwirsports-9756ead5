-- Sitemap lastmod must describe the content, not the bookkeeping.
--
-- articles.updated_at moves whenever ANY job touches a row: hero maintenance,
-- evidence refresh, autopilot status writes. On 12 Dec 2026 that stamped 33 of
-- 54 article URLs with today's date, including articles first published in
-- November; the same block carried 10 Dec two days earlier. Google discounts a
-- lastmod that moves without a content change, and it stops being usable for
-- spotting what is genuinely new.
--
-- FORWARD ONLY, additive, no data loss. Does not touch historical reviews,
-- payments or article status.
SET lock_timeout = '8s';

ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS content_updated_at TIMESTAMPTZ;

-- Backfill: the best honest estimate of when each article's content last
-- changed is the moment it went live (or when it was created, for drafts).
UPDATE public.articles
   SET content_updated_at = COALESCE(published_at, created_at, updated_at)
 WHERE content_updated_at IS NULL;

CREATE OR REPLACE FUNCTION public.articles_touch_content_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF NEW.title IS DISTINCT FROM OLD.title
     OR NEW.body_md IS DISTINCT FROM OLD.body_md
     OR NEW.excerpt IS DISTINCT FROM OLD.excerpt
     OR NEW.seo_title IS DISTINCT FROM OLD.seo_title
     OR NEW.meta_description IS DISTINCT FROM OLD.meta_description
     OR NEW.faq IS DISTINCT FROM OLD.faq
     OR NEW.hero_url IS DISTINCT FROM OLD.hero_url THEN
    NEW.content_updated_at := now();
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS articles_touch_content_updated_at ON public.articles;
CREATE TRIGGER articles_touch_content_updated_at
  BEFORE UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.articles_touch_content_updated_at();

COMMENT ON COLUMN public.articles.content_updated_at IS
  'When the article CONTENT last changed (title, body, excerpt, SEO metadata, FAQ, hero). Bookkeeping writes to updated_at must never move this.';
