-- Spec 038 R140: DB-backed personal motivation cache (24h TTL) + customer waiting-payment Orders badge cursor
-- Safe, additive, idempotent forward migration. Zero destructive DDL.

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Personal motivation 24h cache (stops Lovable AI credit burn on repeated page loads)
CREATE TABLE IF NOT EXISTS public.personal_motivation_cache (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  surface text NOT NULL,
  level integer NOT NULL DEFAULT 1,
  message text NOT NULL,
  source text NOT NULL DEFAULT 'ai',
  reroll_date date NOT NULL DEFAULT CURRENT_DATE,
  reroll_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  PRIMARY KEY (user_id, surface, level)
);

CREATE INDEX IF NOT EXISTS idx_personal_motivation_cache_expires_at
  ON public.personal_motivation_cache (expires_at);

ALTER TABLE public.personal_motivation_cache ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.personal_motivation_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.personal_motivation_cache TO authenticated;
GRANT ALL ON TABLE public.personal_motivation_cache TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'personal_motivation_cache'
      AND policyname = 'personal_motivation_cache_owner_select'
  ) THEN
    CREATE POLICY personal_motivation_cache_owner_select
      ON public.personal_motivation_cache
      FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;
END $$;

-- 2. Customer Store "Orders" waiting-payment bubble seen-at timestamp
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS orders_waiting_seen_at timestamptz;
