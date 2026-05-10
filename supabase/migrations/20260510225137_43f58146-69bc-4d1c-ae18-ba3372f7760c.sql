
-- Bookmarks for duas
CREATE TABLE IF NOT EXISTS public.dua_bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  dua_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dua_id)
);
ALTER TABLE public.dua_bookmarks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "dua_bookmarks own" ON public.dua_bookmarks
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Deen settings per user
CREATE TABLE IF NOT EXISTS public.user_deen_settings (
  user_id uuid PRIMARY KEY,
  dhikr_count integer NOT NULL DEFAULT 0,
  dhikr_target integer NOT NULL DEFAULT 33,
  reminders_enabled boolean NOT NULL DEFAULT true,
  prayer_reminder_time text NOT NULL DEFAULT '05:30',
  dhikr_reminder_time text NOT NULL DEFAULT '07:00',
  dua_reminder_time text NOT NULL DEFAULT '17:00',
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_deen_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deen_settings own" ON public.user_deen_settings
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE TRIGGER user_deen_settings_touch
  BEFORE UPDATE ON public.user_deen_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
