
-- 1. Joins-locked flag
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS joins_locked boolean NOT NULL DEFAULT false;

-- 2. Change history table
CREATE TABLE IF NOT EXISTS public.session_change_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  field text NOT NULL,
  prev_value text,
  new_value text,
  summary text NOT NULL,
  priority text NOT NULL DEFAULT 'low' CHECK (priority IN ('low','medium','high')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS session_change_log_session_id_created_at_idx
  ON public.session_change_log (session_id, created_at DESC);

ALTER TABLE public.session_change_log ENABLE ROW LEVEL SECURITY;

-- View: host or joined participant
DROP POLICY IF EXISTS "Session change log readable to host & joined" ON public.session_change_log;
CREATE POLICY "Session change log readable to host & joined"
ON public.session_change_log
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_change_log.session_id
      AND (
        s.host_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.session_participants p
          WHERE p.session_id = s.id
            AND p.user_id = auth.uid()
            AND p.status IN ('joined','attended','waitlist')
        )
      )
  )
);

-- Insert: only the host of the referenced session, acting as themselves
DROP POLICY IF EXISTS "Host can append to change log" ON public.session_change_log;
CREATE POLICY "Host can append to change log"
ON public.session_change_log
FOR INSERT
TO authenticated
WITH CHECK (
  actor_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_change_log.session_id
      AND s.host_id = auth.uid()
  )
);
