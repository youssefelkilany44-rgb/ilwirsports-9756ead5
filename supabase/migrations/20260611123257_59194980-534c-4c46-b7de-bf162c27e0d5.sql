ALTER TABLE public.admin_preview_prefs
  ADD COLUMN IF NOT EXISTS pinned_admin_tabs text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS diagnostics_collapsed boolean NOT NULL DEFAULT true;