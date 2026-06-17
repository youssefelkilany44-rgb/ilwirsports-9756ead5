
ALTER TABLE public.club_memberships
  ADD COLUMN IF NOT EXISTS renewal_reminder_sent_at timestamptz;

CREATE OR REPLACE FUNCTION public.send_club_renewal_reminders()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer := 0;
BEGIN
  WITH due AS (
    SELECT m.id, m.user_id, m.club_id, m.expires_at, c.name AS club_name
      FROM public.club_memberships m
      JOIN public.clubs c ON c.id = m.club_id
     WHERE m.status = 'active'
       AND m.expires_at IS NOT NULL
       AND m.expires_at > now()
       AND m.expires_at <= now() + interval '7 days'
       AND m.renewal_reminder_sent_at IS NULL
  ), ins AS (
    INSERT INTO public.notifications (user_id, type, title, body, link)
    SELECT user_id,
           'club_membership_renewal',
           'Your ' || club_name || ' membership expires soon',
           'Renew before ' || to_char(expires_at, 'Mon DD') || ' to keep your spot.',
           '/clubs/' || club_id
      FROM due
    RETURNING 1
  )
  UPDATE public.club_memberships
     SET renewal_reminder_sent_at = now()
   WHERE id IN (SELECT id FROM due);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

DO $$ BEGIN
  PERFORM cron.unschedule('club-membership-renewal-reminders');
EXCEPTION WHEN OTHERS THEN NULL; END $$;

SELECT cron.schedule(
  'club-membership-renewal-reminders',
  '15 3 * * *',
  $$ SELECT public.send_club_renewal_reminders(); $$
);
