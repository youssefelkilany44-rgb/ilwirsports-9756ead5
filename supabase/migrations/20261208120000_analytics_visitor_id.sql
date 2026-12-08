-- Visitor-level analytics: stable anonymous visitor id on analytics_events so
-- funnels can be attributed per visitor (not just per tab session), matching
-- the server-side ad conversion events. Anonymous first-party id, no PII.
ALTER TABLE public.analytics_events
  ADD COLUMN IF NOT EXISTS visitor_id uuid;

CREATE INDEX IF NOT EXISTS analytics_events_visitor_idx
  ON public.analytics_events(visitor_id, created_at DESC);
