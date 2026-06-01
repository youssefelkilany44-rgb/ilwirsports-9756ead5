
-- 1. New XP reasons
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'weekly_mission';
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'weekly_milestone';

-- 2. weekly_plans — one persisted plan per user per week
CREATE TABLE IF NOT EXISTS public.weekly_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  week_start date NOT NULL,
  plan jsonb NOT NULL,
  generation_source text NOT NULL DEFAULT 'auto',
  why_text text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start)
);

CREATE INDEX IF NOT EXISTS weekly_plans_user_created_idx
  ON public.weekly_plans (user_id, created_at DESC);

ALTER TABLE public.weekly_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "weekly_plans read own"
  ON public.weekly_plans FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "weekly_plans insert own"
  ON public.weekly_plans FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 3. weekly_milestone_unlocks — one milestone reward per user per week
CREATE TABLE IF NOT EXISTS public.weekly_milestone_unlocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  week_start date NOT NULL,
  xp_awarded int NOT NULL DEFAULT 150,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start)
);

ALTER TABLE public.weekly_milestone_unlocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "weekly_milestone_unlocks read own"
  ON public.weekly_milestone_unlocks FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "weekly_milestone_unlocks insert own"
  ON public.weekly_milestone_unlocks FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 4. Lock mission completions: no more deletes (anti-exploit)
DROP POLICY IF EXISTS "plan_completions delete own" ON public.plan_item_completions;
