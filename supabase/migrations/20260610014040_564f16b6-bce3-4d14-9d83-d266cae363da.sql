-- /discover discovery-rails hot-path indexes.
-- Each index targets the exact filter+sort the rails loader runs.

-- articles: WHERE status='published' ORDER BY published_at DESC
CREATE INDEX IF NOT EXISTS idx_articles_published_pub_at
  ON public.articles (published_at DESC NULLS LAST)
  WHERE status = 'published';

-- articles: weighted scoring scans sport_slug / country_code / city of
-- recent published rows.
CREATE INDEX IF NOT EXISTS idx_articles_published_sport
  ON public.articles (sport_slug, published_at DESC)
  WHERE status = 'published' AND sport_slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_articles_published_country
  ON public.articles (country_code, published_at DESC)
  WHERE status = 'published' AND country_code IS NOT NULL;

-- clubs: WHERE is_public=true ORDER BY member_count DESC
CREATE INDEX IF NOT EXISTS idx_clubs_public_member_count
  ON public.clubs (member_count DESC NULLS LAST)
  WHERE is_public = true;

-- sessions: WHERE visibility='public' AND status='scheduled' AND start_at>=now()
--          ORDER BY start_at ASC
CREATE INDEX IF NOT EXISTS idx_sessions_public_scheduled_start
  ON public.sessions (start_at ASC)
  WHERE visibility = 'public' AND status = 'scheduled';
