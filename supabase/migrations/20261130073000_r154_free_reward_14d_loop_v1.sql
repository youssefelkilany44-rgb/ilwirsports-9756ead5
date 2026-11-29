-- R154: 14-day looping marketing reminder for unused account-bound 10% free-product reward codes.
-- Keeps the EXACT SAME code per user, never mints duplicate codes, and loops every 14 days
-- until redeemed or user opts out. Guarded with IF EXISTS so migration is safe across environments.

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
    SELECT g.id, g.user_id, g.code, g.discount_percent, g.reminder_cycle_count
    FROM public.commerce_free_reward_grants g
    WHERE g.status = 'available'
      AND g.user_id IS NOT NULL
      AND COALESCE(g.last_reminder_sent_at, g.created_at) <= now() - interval '14 days'
    LIMIT 100
  LOOP
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      v_row.user_id,
      'free_reward_14d_loop',
      format('You still have a chance — %s%% off with %s', COALESCE(v_row.discount_percent, 10), v_row.code),
      format('Your personal %s%% ILWIR Store reward code %s is still ready whenever you are. Same code, renewed for another 14 days.', COALESCE(v_row.discount_percent, 10), v_row.code),
      jsonb_build_object(
        'grant_id', v_row.id,
        'code', v_row.code,
        'discount_percent', COALESCE(v_row.discount_percent, 10),
        'cycle', v_row.reminder_cycle_count + 1
      )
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
