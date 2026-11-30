-- R154/R155: 14-day looping marketing reminder for unused account-bound 10% free-product reward grants.
-- Schema-verified against live Postgres:
--   commerce_free_reward_grants: (id, user_id, source_claim_id, source_product_id, policy_revision,
--     issued_targets, issued_min_margin_bps, percent, currency, issued_at, expires_at, issued_scope)
--   notifications: (id, user_id, type, title, body, link, read_at, created_at)

SET lock_timeout = '3s';
SET statement_timeout = '30s';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'commerce_free_reward_grants'
  ) THEN
    ALTER TABLE public.commerce_free_reward_grants
      ADD COLUMN IF NOT EXISTS last_reminder_sent_at timestamptz,
      ADD COLUMN IF NOT EXISTS reminder_cycle_count integer NOT NULL DEFAULT 0;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.send_free_reward_14d_loop_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sent integer := 0;
  v_row record;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'commerce_free_reward_grants'
  ) THEN
    RETURN 0;
  END IF;

  FOR v_row IN
    SELECT g.id, g.user_id, COALESCE(g.percent, 10) AS pct, g.reminder_cycle_count
    FROM public.commerce_free_reward_grants g
    WHERE g.user_id IS NOT NULL
      AND (g.expires_at IS NULL OR g.expires_at > now())
      AND COALESCE(g.last_reminder_sent_at, g.issued_at) <= now() - interval '14 days'
    LIMIT 100
  LOOP
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      v_row.user_id,
      'free_reward_14d_loop',
      format('You still have a chance — %s%% off your next ILWIR order', v_row.pct),
      format('Your personal %s%% ILWIR Store reward code is still ready whenever you are. Same code, renewed for another 14 days.', v_row.pct),
      '/store'
    );

    UPDATE public.commerce_free_reward_grants
    SET last_reminder_sent_at = now(),
        reminder_cycle_count = reminder_cycle_count + 1
    WHERE id = v_row.id;

    v_sent := v_sent + 1;
  END LOOP;

  RETURN v_sent;
END;
$$;

REVOKE ALL ON FUNCTION public.send_free_reward_14d_loop_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_free_reward_14d_loop_reminders() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.schedule(
      'r154-free-reward-14d-loop',
      '0 3 * * *',
      'SELECT public.send_free_reward_14d_loop_reminders();'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
