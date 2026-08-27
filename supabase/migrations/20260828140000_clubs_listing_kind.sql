-- Separate directory (SEO) club pages from community clubs people actually join.
--
-- The clubs table holds ~113 rows created to be indexable landing pages for
-- well-known clubs. They are not member-led communities, but nothing in the
-- schema said so, so every surface treated them as real clubs.
--
-- Their pages must keep serving and stay indexed. What changes is that they no
-- longer fill the in-app Clubs tab, where a user is looking for somewhere to
-- actually play.
--
-- Safe to run more than once.

ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS listing_kind text;

-- Backfill: every club that exists at this point was created as a directory
-- page, per the owner's own account of the data. Scoped to NULL so a re-run
-- cannot overwrite a club that has since been reclassified.
UPDATE public.clubs
   SET listing_kind = 'directory'
 WHERE listing_kind IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'clubs_listing_kind_check'
       AND conrelid = 'public.clubs'::regclass
  ) THEN
    ALTER TABLE public.clubs
      ADD CONSTRAINT clubs_listing_kind_check
      CHECK (listing_kind IS NULL OR listing_kind IN ('community', 'directory'));
  END IF;
END $$;

-- A club created from here on is a real community club until someone says
-- otherwise. Only the historic seed rows are directory pages.
ALTER TABLE public.clubs
  ALTER COLUMN listing_kind SET DEFAULT 'community';

-- Discovery filters on this on every load of the Clubs tab.
CREATE INDEX IF NOT EXISTS clubs_listing_kind_idx
  ON public.clubs (listing_kind);
