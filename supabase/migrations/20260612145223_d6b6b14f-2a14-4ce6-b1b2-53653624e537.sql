ALTER TABLE public.webhook_events REPLICA IDENTITY FULL;
ALTER TABLE public.payment_audit_logs REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.webhook_events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_audit_logs;