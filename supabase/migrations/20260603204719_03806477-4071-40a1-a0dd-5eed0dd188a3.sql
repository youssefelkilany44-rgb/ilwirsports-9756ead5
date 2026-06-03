
-- 1) Signals table (one row per venue)
CREATE TABLE IF NOT EXISTS public.venue_signals (
  venue_id uuid PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
  favorites_count integer NOT NULL DEFAULT 0,
  sessions_count integer NOT NULL DEFAULT 0,
  sessions_30d integer NOT NULL DEFAULT 0,
  trending_score numeric NOT NULL DEFAULT 0,
  popular_score numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.venue_signals TO anon, authenticated;
GRANT ALL ON public.venue_signals TO service_role;

ALTER TABLE public.venue_signals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "venue_signals public read" ON public.venue_signals;
CREATE POLICY "venue_signals public read"
  ON public.venue_signals FOR SELECT
  USING (true);

CREATE INDEX IF NOT EXISTS idx_venue_signals_trending ON public.venue_signals (trending_score DESC);
CREATE INDEX IF NOT EXISTS idx_venue_signals_popular  ON public.venue_signals (popular_score  DESC);

-- 2) Run log
CREATE TABLE IF NOT EXISTS public.venue_signals_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  rows_upserted integer,
  error text
);

GRANT SELECT ON public.venue_signals_runs TO authenticated;
GRANT ALL ON public.venue_signals_runs TO service_role;

ALTER TABLE public.venue_signals_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "venue_signals_runs admin read" ON public.venue_signals_runs;
CREATE POLICY "venue_signals_runs admin read"
  ON public.venue_signals_runs FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- 3) Refresh function
CREATE OR REPLACE FUNCTION public.refresh_venue_signals()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _run_id uuid;
  _n integer := 0;
  _err text;
BEGIN
  INSERT INTO public.venue_signals_runs (started_at) VALUES (now()) RETURNING id INTO _run_id;

  BEGIN
    WITH fav AS (
      SELECT venue_id, COUNT(*)::int AS favorites_count
      FROM public.user_favorite_venues
      GROUP BY venue_id
    ),
    sess AS (
      SELECT venue_id,
             COUNT(*)::int AS sessions_count,
             COUNT(*) FILTER (WHERE start_at >= now() - interval '30 days')::int AS sessions_30d,
             COUNT(*) FILTER (WHERE start_at >= now() - interval '7 days')::int  AS sessions_7d
      FROM public.sessions
      WHERE venue_id IS NOT NULL
        AND status <> 'cancelled'
      GROUP BY venue_id
    ),
    base AS (
      SELECT v.id AS venue_id,
             COALESCE(f.favorites_count, 0) AS favorites_count,
             COALESCE(s.sessions_count, 0)  AS sessions_count,
             COALESCE(s.sessions_30d, 0)    AS sessions_30d,
             COALESCE(s.sessions_7d, 0)     AS sessions_7d
      FROM public.venues v
      LEFT JOIN fav  f ON f.venue_id = v.id
      LEFT JOIN sess s ON s.venue_id = v.id
    ),
    scored AS (
      SELECT venue_id,
             favorites_count,
             sessions_count,
             sessions_30d,
             -- trending: weight recent 7d heavily, mild boost from favorites
             (sessions_7d * 3.0 + sessions_30d * 1.0 + favorites_count * 0.5) AS trending_score,
             -- popular: lifetime sessions + favorites
             (sessions_count * 1.0 + favorites_count * 2.0) AS popular_score
      FROM base
    ),
    up AS (
      INSERT INTO public.venue_signals AS vs (
        venue_id, favorites_count, sessions_count, sessions_30d,
        trending_score, popular_score, updated_at
      )
      SELECT venue_id, favorites_count, sessions_count, sessions_30d,
             trending_score, popular_score, now()
      FROM scored
      ON CONFLICT (venue_id) DO UPDATE SET
        favorites_count = EXCLUDED.favorites_count,
        sessions_count  = EXCLUDED.sessions_count,
        sessions_30d    = EXCLUDED.sessions_30d,
        trending_score  = EXCLUDED.trending_score,
        popular_score   = EXCLUDED.popular_score,
        updated_at      = now()
      RETURNING 1
    )
    SELECT count(*) INTO _n FROM up;

    UPDATE public.venue_signals_runs
      SET finished_at = now(), rows_upserted = _n
      WHERE id = _run_id;

    RETURN _n;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _err = MESSAGE_TEXT;
    UPDATE public.venue_signals_runs
      SET finished_at = now(), error = _err
      WHERE id = _run_id;
    RAISE;
  END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.refresh_venue_signals() FROM anon, public;
GRANT  EXECUTE ON FUNCTION public.refresh_venue_signals() TO service_role;

-- Initial seed so reads immediately return something
SELECT public.refresh_venue_signals();
