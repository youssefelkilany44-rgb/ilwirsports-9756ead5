
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS deen_badges_public boolean NOT NULL DEFAULT false;

ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS weather_tone_at_attended text,
  ADD COLUMN IF NOT EXISTS venue_type_at_attended text;

CREATE INDEX IF NOT EXISTS session_participants_weather_attended_idx
  ON public.session_participants(user_id)
  WHERE weather_tone_at_attended IS NOT NULL;

INSERT INTO public.achievements (code, title, description, category, tier, threshold_amount, is_hidden)
VALUES
  ('weather_rain_or_shine', 'Rain or Shine',
   'Attended an outdoor session in rain-ish weather (medium / high / storm).',
   'activity', 'silver', 1, true)
ON CONFLICT (code) DO NOTHING;

UPDATE public.achievements
   SET description = 'Logged prayers on 7+ days, bookmarked a dua, and completed a weekly Deen plan.',
       threshold_amount = COALESCE(threshold_amount, 1)
 WHERE code = 'deen_spiritual_athlete';

SELECT public.refresh_achievement_rarity();
