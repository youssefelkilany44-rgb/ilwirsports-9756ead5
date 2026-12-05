-- Free-claim reward: 14-day EMAIL reminder loop (replaces the R154 in-app-only loop).
-- Spec: r125 (owner request 27 Nov): send the reward code by email, with paid-product
-- recommendations, and re-send every 14 days while the code is unused and unexpired.
-- The reminder is marketing: the app hook only mails users with an opted-in
-- marketing_email_consent row. This migration only selects DUE grants and records sends.
SET lock_timeout = '5s';

DO $$
BEGIN
  IF to_regclass('public.commerce_free_reward_grants') IS NULL THEN
    RAISE EXCEPTION 'commerce_free_reward_grants missing: install the reward schema first';
  END IF;
END $$;

ALTER TABLE public.commerce_free_reward_grants
  ADD COLUMN IF NOT EXISTS last_reminder_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_cycle_count integer NOT NULL DEFAULT 0;
GRANT SELECT, UPDATE (last_reminder_sent_at, reminder_cycle_count)
  ON public.commerce_free_reward_grants TO service_role;

-- Due = unexpired, no paid/shipped order yet (shared first-purchase ledger), last mail
-- (or issue time) at least 14 days ago.
CREATE OR REPLACE FUNCTION public.free_reward_14d_due_v1(p_limit integer DEFAULT 50)
RETURNS TABLE(grant_id uuid, user_id uuid, percent integer, code text, expires_at timestamptz,
              issued_targets jsonb, cycle integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT g.id, g.user_id, g.percent, 'IFR-' || upper(replace(g.id::text, '-', '')),
         g.expires_at, g.issued_targets, g.reminder_cycle_count + 1
  FROM public.commerce_free_reward_grants g
  WHERE g.expires_at > pg_catalog.now()
    AND coalesce(g.last_reminder_sent_at, g.issued_at) <= pg_catalog.now() - interval '14 days'
    AND NOT EXISTS (SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 b WHERE b.user_id = g.user_id)
  ORDER BY coalesce(g.last_reminder_sent_at, g.issued_at)
  LIMIT greatest(1, least(coalesce(p_limit, 50), 200));
$$;

-- Records a send; the cycle check makes a double call a no-op.
CREATE OR REPLACE FUNCTION public.free_reward_14d_mark_sent_v1(p_grant uuid, p_cycle integer)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  WITH u AS (
    UPDATE public.commerce_free_reward_grants
       SET last_reminder_sent_at = pg_catalog.now(), reminder_cycle_count = p_cycle
     WHERE id = p_grant AND reminder_cycle_count = p_cycle - 1
    RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM u);
$$;

REVOKE ALL ON FUNCTION public.free_reward_14d_due_v1(integer), public.free_reward_14d_mark_sent_v1(uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.free_reward_14d_due_v1(integer), public.free_reward_14d_mark_sent_v1(uuid, integer)
  TO service_role;

-- The old R154 function wrote an in-app notification with no code. Make it inert.
CREATE OR REPLACE FUNCTION public.send_free_reward_14d_loop_reminders()
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ SELECT 0; $$;

DO $$
DECLARE j record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR j IN SELECT jobid FROM cron.job WHERE jobname IN ('r154-free-reward-14d-loop', 'free-reward-14d-email-loop') LOOP
      PERFORM cron.unschedule(j.jobid);
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
       AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
      PERFORM cron.schedule('free-reward-14d-email-loop', '0 2 * * *', $cmd$
        select net.http_post(
          url := 'https://ilwirsports.app/api/public/hooks/free-reward-reminders',
          headers := jsonb_build_object('Content-Type','application/json',
            'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')),
          body := '{}'::jsonb) as request_id;
      $cmd$);
    ELSE
      RAISE WARNING 'pg_net or vault cron_secret missing: free-reward-14d-email-loop NOT scheduled';
    END IF;
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';
