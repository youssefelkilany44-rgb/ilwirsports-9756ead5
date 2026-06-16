
-- MEM lifecycle emails + reminders + ended-state tracking
ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS renewal_reminder_period_end timestamptz,
  ADD COLUMN IF NOT EXISTS ended_notified_period_end   timestamptz;

ALTER TABLE public.membership_billing_events
  ADD COLUMN IF NOT EXISTS receipt_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS memberships_period_end_sweep_idx
  ON public.memberships (period_end)
  WHERE period_end IS NOT NULL;
