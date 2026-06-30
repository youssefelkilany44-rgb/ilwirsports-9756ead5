
-- 1. profiles flags
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS allow_ai_calls boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ai_call_trial_session_id uuid NULL;

-- 2. sessions flag
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS ai_calls_enabled boolean NOT NULL DEFAULT false;

-- 3. session_call_attempts
CREATE TABLE IF NOT EXISTS public.session_call_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','calling','answered','voicemail','no_answer','failed')),
  try_number int NOT NULL DEFAULT 1,
  answer text NULL CHECK (answer IN ('yes','no','late')),
  summary text NULL,
  bland_call_id text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS session_call_attempts_session_idx
  ON public.session_call_attempts(session_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS session_call_attempts_bland_idx
  ON public.session_call_attempts(bland_call_id);

GRANT SELECT ON public.session_call_attempts TO authenticated;
GRANT ALL ON public.session_call_attempts TO service_role;

ALTER TABLE public.session_call_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Host or scorekeeper reads call attempts" ON public.session_call_attempts;
CREATE POLICY "Host or scorekeeper reads call attempts"
ON public.session_call_attempts
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_call_attempts.session_id
      AND s.host_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.session_scorekeepers sk
    WHERE sk.session_id = session_call_attempts.session_id
      AND sk.user_id = auth.uid()
  )
  OR session_call_attempts.user_id = auth.uid()
);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.tg_session_call_attempts_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_session_call_attempts_updated ON public.session_call_attempts;
CREATE TRIGGER trg_session_call_attempts_updated
BEFORE UPDATE ON public.session_call_attempts
FOR EACH ROW EXECUTE FUNCTION public.tg_session_call_attempts_updated_at();
