CREATE POLICY "Users select own prayer logs" ON public.prayer_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own prayer logs" ON public.prayer_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own prayer logs" ON public.prayer_logs FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own prayer logs" ON public.prayer_logs FOR DELETE TO authenticated USING (auth.uid() = user_id);