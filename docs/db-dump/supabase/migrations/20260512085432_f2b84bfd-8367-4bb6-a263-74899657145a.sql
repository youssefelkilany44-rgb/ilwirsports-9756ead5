
-- Extend xp_reason enum
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'plan_complete';

-- =========== reward_unlocks ===========
CREATE TABLE IF NOT EXISTS public.reward_unlocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  reward_code text NOT NULL,
  level int NOT NULL,
  percent int NOT NULL,
  label text NOT NULL,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, reward_code)
);
CREATE INDEX IF NOT EXISTS reward_unlocks_user_idx ON public.reward_unlocks(user_id, unlocked_at DESC);
ALTER TABLE public.reward_unlocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "reward_unlocks read own" ON public.reward_unlocks
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "reward_unlocks insert own" ON public.reward_unlocks
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- =========== plan_item_completions ===========
CREATE TABLE IF NOT EXISTS public.plan_item_completions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  week_start date NOT NULL,
  category text NOT NULL CHECK (category IN ('sport','deen','challenge')),
  title text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start, category, title)
);
CREATE INDEX IF NOT EXISTS plan_completions_user_idx ON public.plan_item_completions(user_id, week_start DESC);
ALTER TABLE public.plan_item_completions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plan_completions read own" ON public.plan_item_completions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "plan_completions insert own" ON public.plan_item_completions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "plan_completions delete own" ON public.plan_item_completions
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- =========== Trigger: award XP on plan completion ===========
CREATE OR REPLACE FUNCTION public.award_xp_on_plan_complete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, metadata)
  VALUES (
    NEW.user_id,
    CASE WHEN NEW.category = 'challenge' THEN 50 ELSE 20 END,
    'plan_complete',
    NEW.category,
    NEW.id,
    jsonb_build_object('title', NEW.title, 'week_start', NEW.week_start)
  )
  ON CONFLICT (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_award_xp_on_plan_complete ON public.plan_item_completions;
CREATE TRIGGER trg_award_xp_on_plan_complete
AFTER INSERT ON public.plan_item_completions
FOR EACH ROW EXECUTE FUNCTION public.award_xp_on_plan_complete();

-- =========== Scheduled weekly plan reminder ===========
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.send_weekly_plan_reminders()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, type, title, body, link)
  SELECT
    p.id,
    'plan_reminder',
    'Your week of identity awaits',
    'Tick off today''s Sport and Deen actions to keep your streak alive.',
    '/profile'
  FROM public.profiles p
  WHERE p.onboarded = true
    AND NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = p.id
        AND n.type = 'plan_reminder'
        AND n.created_at::date = CURRENT_DATE
    );
END;
$$;

-- Unschedule existing job if present, then reschedule
DO $$
BEGIN
  PERFORM cron.unschedule('weekly-plan-reminders');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'weekly-plan-reminders',
  '0 9 * * *',
  $$ SELECT public.send_weekly_plan_reminders(); $$
);
