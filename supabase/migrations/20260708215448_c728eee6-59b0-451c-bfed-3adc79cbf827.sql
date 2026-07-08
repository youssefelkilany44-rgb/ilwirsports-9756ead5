CREATE TABLE IF NOT EXISTS public.nearest_mosque_cache (
  cache_key TEXT PRIMARY KEY,
  found BOOLEAN NOT NULL,
  payload JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ttl_ms BIGINT NOT NULL
);

GRANT ALL ON public.nearest_mosque_cache TO service_role;
ALTER TABLE public.nearest_mosque_cache ENABLE ROW LEVEL SECURITY;
-- No policies: only service_role (bypasses RLS) may read/write. Clients never touch this table.

CREATE INDEX IF NOT EXISTS nearest_mosque_cache_fetched_at_idx
  ON public.nearest_mosque_cache (fetched_at);