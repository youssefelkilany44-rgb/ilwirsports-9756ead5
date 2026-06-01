
-- Enums
DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('upload', 'venue');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_review_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- participant_payments
CREATE TABLE IF NOT EXISTS public.participant_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  method public.payment_method NOT NULL,
  receipt_url text,
  receipt_path text,
  status public.payment_review_status NOT NULL DEFAULT 'pending',
  approved_by uuid,
  approved_at timestamptz,
  notes text,
  amount_cents integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, user_id)
);

CREATE INDEX IF NOT EXISTS pp_session_idx ON public.participant_payments(session_id);
CREATE INDEX IF NOT EXISTS pp_user_idx ON public.participant_payments(user_id);

ALTER TABLE public.participant_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pp read own or host"
  ON public.participant_payments FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_session_host(session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

CREATE POLICY "pp insert own"
  ON public.participant_payments FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "pp update own pending"
  ON public.participant_payments FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND status = 'pending')
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "pp update host"
  ON public.participant_payments FOR UPDATE TO authenticated
  USING (
    public.is_session_host(session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

CREATE TRIGGER pp_touch BEFORE UPDATE ON public.participant_payments
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- payment_messages (private host<->participant)
CREATE TABLE IF NOT EXISTS public.payment_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL,  -- the paying participant
  sender_id uuid NOT NULL,
  body text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pm_thread_idx ON public.payment_messages(session_id, participant_id, created_at);

ALTER TABLE public.payment_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pm read thread"
  ON public.payment_messages FOR SELECT TO authenticated
  USING (
    auth.uid() = participant_id
    OR public.is_session_host(session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

CREATE POLICY "pm insert sender"
  ON public.payment_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (
      auth.uid() = participant_id
      OR public.is_session_host(session_id, auth.uid())
    )
  );

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.participant_payments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_messages;

-- Storage policies for manual-payments bucket
-- Path layout: {session_id}/{user_id}/{filename}
DROP POLICY IF EXISTS "manual payments read own" ON storage.objects;
DROP POLICY IF EXISTS "manual payments read host" ON storage.objects;
DROP POLICY IF EXISTS "manual payments insert own" ON storage.objects;

CREATE POLICY "manual payments read own"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'manual-payments'
    AND auth.uid()::text = (storage.foldername(name))[2]
  );

CREATE POLICY "manual payments read host"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'manual-payments'
    AND EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id::text = (storage.foldername(name))[1]
        AND s.host_id = auth.uid()
    )
  );

CREATE POLICY "manual payments insert own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'manual-payments'
    AND auth.uid()::text = (storage.foldername(name))[2]
  );
