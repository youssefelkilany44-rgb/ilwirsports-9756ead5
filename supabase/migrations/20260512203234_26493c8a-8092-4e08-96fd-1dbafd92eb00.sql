
-- 1) Extend xp_reason enum
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'attendance_scan';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'prayer_streak_milestone';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'dhikr_session';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'barakah_daily';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'no_show_avoided';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'positive_rating';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'club_join';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'friend_invite';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'punctuality';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'club_activity';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'goal_logged';

-- 2) XP category enum + column
DO $$ BEGIN
  CREATE TYPE xp_category AS ENUM ('barakah','brotherhood','activity','leadership','consistency');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.xp_events
  ADD COLUMN IF NOT EXISTS category xp_category;

CREATE OR REPLACE FUNCTION public.xp_event_set_category()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.category IS NOT NULL THEN RETURN NEW; END IF;
  NEW.category := CASE NEW.reason::text
    WHEN 'prayer' THEN 'barakah'::xp_category
    WHEN 'prayer_streak_milestone' THEN 'barakah'::xp_category
    WHEN 'dhikr_session' THEN 'barakah'::xp_category
    WHEN 'barakah_daily' THEN 'barakah'::xp_category
    WHEN 'session_joined' THEN 'brotherhood'::xp_category
    WHEN 'session_attended' THEN 'activity'::xp_category
    WHEN 'attendance_scan' THEN 'activity'::xp_category
    WHEN 'session_hosted' THEN 'leadership'::xp_category
    WHEN 'mvp' THEN 'leadership'::xp_category
    WHEN 'no_show_avoided' THEN 'consistency'::xp_category
    WHEN 'positive_rating' THEN 'brotherhood'::xp_category
    WHEN 'club_join' THEN 'brotherhood'::xp_category
    WHEN 'club_activity' THEN 'brotherhood'::xp_category
    WHEN 'friend_invite' THEN 'leadership'::xp_category
    WHEN 'punctuality' THEN 'consistency'::xp_category
    WHEN 'plan_complete' THEN 'consistency'::xp_category
    WHEN 'streak_bonus' THEN 'consistency'::xp_category
    WHEN 'goal_logged' THEN 'activity'::xp_category
    ELSE 'activity'::xp_category
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS xp_event_set_category_trg ON public.xp_events;
CREATE TRIGGER xp_event_set_category_trg
BEFORE INSERT ON public.xp_events
FOR EACH ROW EXECUTE FUNCTION public.xp_event_set_category();

-- backfill nulls
UPDATE public.xp_events SET category = 'activity'::xp_category WHERE category IS NULL;

-- 3) Reward points ledger
CREATE TABLE IF NOT EXISTS public.reward_points_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  delta integer NOT NULL,
  source text NOT NULL,
  ref_type text,
  ref_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reward_points_ledger_user_idx ON public.reward_points_ledger(user_id, created_at DESC);

ALTER TABLE public.reward_points_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rpl read own" ON public.reward_points_ledger;
CREATE POLICY "rpl read own" ON public.reward_points_ledger
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(auth.uid(),'admin'));

CREATE OR REPLACE VIEW public.reward_points_balance AS
  SELECT user_id, COALESCE(SUM(delta),0)::int AS balance
  FROM public.reward_points_ledger GROUP BY user_id;

-- 10% reward points on each xp event
CREATE OR REPLACE FUNCTION public.xp_to_reward_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _pts int;
BEGIN
  _pts := GREATEST(1, (NEW.amount * 10) / 100);
  IF NEW.amount > 0 THEN
    INSERT INTO public.reward_points_ledger(user_id, delta, source, ref_type, ref_id, metadata)
    VALUES (NEW.user_id, _pts, 'xp_event', NEW.ref_type, NEW.ref_id, jsonb_build_object('xp', NEW.amount, 'reason', NEW.reason));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_xp_to_reward_points ON public.xp_events;
CREATE TRIGGER trg_xp_to_reward_points
AFTER INSERT ON public.xp_events
FOR EACH ROW EXECUTE FUNCTION public.xp_to_reward_points();

-- 4) Achievements catalog
CREATE TABLE IF NOT EXISTS public.achievements (
  code text PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL,
  category xp_category NOT NULL,
  threshold_amount int,
  icon text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "achievements read" ON public.achievements;
CREATE POLICY "achievements read" ON public.achievements FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "achievements admin write" ON public.achievements;
CREATE POLICY "achievements admin write" ON public.achievements FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin')) WITH CHECK (has_role(auth.uid(),'admin'));

INSERT INTO public.achievements(code,title,description,category,threshold_amount,icon) VALUES
  ('first_session','First Whistle','Joined your first ILWIR session.','brotherhood',1,'whistle'),
  ('attended_5','Reliable Brother','Attended 5 sessions confirmed by QR scan.','consistency',5,'shield'),
  ('attended_25','Pillar of the Pitch','Attended 25 sessions.','consistency',25,'pillar'),
  ('hosted_1','First Host','Hosted your first session.','leadership',1,'crown'),
  ('hosted_10','Captain of the Court','Hosted 10 sessions.','leadership',10,'crown-gold'),
  ('mvp_1','MVP Spark','Earned MVP for the first time.','leadership',1,'star'),
  ('barakah_streak_7','7-Day Barakah','Maintained a 7-day prayer streak.','barakah',7,'moon'),
  ('barakah_streak_30','30-Day Barakah','Maintained a 30-day prayer streak.','barakah',30,'moon-gold'),
  ('club_member','Brotherhood Joined','Joined your first club.','brotherhood',1,'shield'),
  ('punctual_5','Always On Time','5 punctuality bonuses.','consistency',5,'clock')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.user_achievements (
  user_id uuid NOT NULL,
  code text NOT NULL REFERENCES public.achievements(code) ON DELETE CASCADE,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code)
);
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ua read own" ON public.user_achievements;
CREATE POLICY "ua read own" ON public.user_achievements FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(auth.uid(),'admin'));

-- 5) Session polls
CREATE TABLE IF NOT EXISTS public.session_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  question text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  closes_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS session_polls_session_idx ON public.session_polls(session_id, created_at DESC);
ALTER TABLE public.session_polls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "polls read participants" ON public.session_polls;
CREATE POLICY "polls read participants" ON public.session_polls FOR SELECT TO authenticated
  USING (is_session_participant(session_id, auth.uid()) OR is_session_host(session_id, auth.uid()));
DROP POLICY IF EXISTS "polls insert host" ON public.session_polls;
CREATE POLICY "polls insert host" ON public.session_polls FOR INSERT TO authenticated
  WITH CHECK (is_session_host(session_id, auth.uid()) AND created_by = auth.uid());

CREATE TABLE IF NOT EXISTS public.session_poll_votes (
  poll_id uuid NOT NULL REFERENCES public.session_polls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  option_index int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id)
);
ALTER TABLE public.session_poll_votes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "poll votes read" ON public.session_poll_votes;
CREATE POLICY "poll votes read" ON public.session_poll_votes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.session_polls p WHERE p.id = poll_id AND (is_session_participant(p.session_id, auth.uid()) OR is_session_host(p.session_id, auth.uid()))));
DROP POLICY IF EXISTS "poll votes write own" ON public.session_poll_votes;
CREATE POLICY "poll votes write own" ON public.session_poll_votes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.session_polls p WHERE p.id = poll_id AND is_session_participant(p.session_id, auth.uid())));

-- 6) Session memories (post-session archive)
CREATE TABLE IF NOT EXISTS public.session_memories (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  archived_at timestamptz NOT NULL DEFAULT now(),
  attendance_count int NOT NULL DEFAULT 0,
  mvp_user_id uuid,
  highlights jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.session_memories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "memories read" ON public.session_memories;
CREATE POLICY "memories read" ON public.session_memories FOR SELECT TO authenticated
  USING (is_session_participant(session_id, auth.uid()) OR is_session_host(session_id, auth.uid()) OR has_role(auth.uid(),'admin'));

-- 7) AI Coach snapshots
CREATE TABLE IF NOT EXISTS public.ai_coach_snapshots (
  user_id uuid PRIMARY KEY,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  generated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_coach_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "coach read own" ON public.ai_coach_snapshots;
CREATE POLICY "coach read own" ON public.ai_coach_snapshots FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(auth.uid(),'admin'));
DROP POLICY IF EXISTS "coach upsert own" ON public.ai_coach_snapshots;
CREATE POLICY "coach upsert own" ON public.ai_coach_snapshots FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "coach update own" ON public.ai_coach_snapshots;
CREATE POLICY "coach update own" ON public.ai_coach_snapshots FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- 8) payment_messages extension
DO $$ BEGIN
  CREATE TYPE payment_message_kind AS ENUM ('text','image','system','quick_action');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.payment_messages
  ADD COLUMN IF NOT EXISTS kind payment_message_kind NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS reply_to uuid;

-- 9) sessions pinned message
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS pinned_message_id uuid;

-- 10) realtime publication (safe re-add)
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.session_participants;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.participant_payments;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.xp_events;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.session_polls;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.session_poll_votes;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
