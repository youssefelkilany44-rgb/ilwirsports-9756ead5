
-- C1: drop redundant overly-permissive insert policy on payment_messages
DROP POLICY IF EXISTS rls_restore_pm_insert_own ON public.payment_messages;

-- C2: remove internal tables from realtime publication
ALTER PUBLICATION supabase_realtime DROP TABLE public.admin_email_alerts;
ALTER PUBLICATION supabase_realtime DROP TABLE public.webhook_events;

-- H2: session_polls SELECT must check session visibility
DROP POLICY IF EXISTS "Authenticated can view polls" ON public.session_polls;
CREATE POLICY "Members can view session polls"
  ON public.session_polls
  FOR SELECT
  TO authenticated
  USING (public.can_view_session(session_id, auth.uid()));

-- H1: store_deployment must not be anon-readable
DROP POLICY IF EXISTS "deployment read all" ON public.store_deployment;
CREATE POLICY "deployment read authenticated"
  ON public.store_deployment
  FOR SELECT
  TO authenticated
  USING (true);
