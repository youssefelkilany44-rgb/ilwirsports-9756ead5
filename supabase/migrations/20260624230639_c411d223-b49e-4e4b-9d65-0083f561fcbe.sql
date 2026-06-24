ALTER TABLE public.flex_matches
  ADD COLUMN IF NOT EXISTS qr_token text UNIQUE DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS side_a_scanned_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS side_b_scanned_at timestamptz DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_flex_matches_qr_token
  ON public.flex_matches(qr_token)
  WHERE qr_token IS NOT NULL;