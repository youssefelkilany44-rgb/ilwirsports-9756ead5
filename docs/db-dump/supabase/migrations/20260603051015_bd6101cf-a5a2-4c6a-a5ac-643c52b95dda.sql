CREATE POLICY "Users select own deen settings" ON public.user_deen_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own deen settings" ON public.user_deen_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own deen settings" ON public.user_deen_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own deen settings" ON public.user_deen_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);