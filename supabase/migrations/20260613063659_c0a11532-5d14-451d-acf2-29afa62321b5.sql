CREATE TABLE IF NOT EXISTS public.user_streaks (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  current_days integer NOT NULL DEFAULT 0,
  longest_days integer NOT NULL DEFAULT 0,
  last_active_date date,
  freezes_available integer NOT NULL DEFAULT 1,
  freezes_refilled_month text,
  last_freeze_used_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.user_streaks TO authenticated;
GRANT ALL ON public.user_streaks TO service_role;

ALTER TABLE public.user_streaks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_streaks read own"
  ON public.user_streaks FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_user_streaks_updated ON public.user_streaks(updated_at);