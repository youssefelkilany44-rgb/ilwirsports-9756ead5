
ALTER TABLE public.admin_audit_log
  ADD COLUMN IF NOT EXISTS target_table text,
  ADD COLUMN IF NOT EXISTS target_id text,
  ADD COLUMN IF NOT EXISTS "before" jsonb,
  ADD COLUMN IF NOT EXISTS "after" jsonb;

CREATE INDEX IF NOT EXISTS admin_audit_log_target_idx
  ON public.admin_audit_log (target_table, target_id, created_at DESC);
