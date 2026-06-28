
-- Smart Attendance / RSVP fields
ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS rsvp_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS rsvp_eta_min int NULL,
  ADD COLUMN IF NOT EXISTS rsvp_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'session_participants_rsvp_status_chk'
  ) THEN
    ALTER TABLE public.session_participants
      ADD CONSTRAINT session_participants_rsvp_status_chk
      CHECK (rsvp_status IN ('pending','in','late','out'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS session_participants_session_rsvp_idx
  ON public.session_participants (session_id, rsvp_status);

-- Host-tunable smart-attendance knobs
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS min_confirmed int NULL,
  ADD COLUMN IF NOT EXISTS auto_release_unconfirmed boolean NOT NULL DEFAULT false;

-- Realtime for RSVP card live updates
ALTER TABLE public.session_participants REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='session_participants'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.session_participants';
  END IF;
END $$;
