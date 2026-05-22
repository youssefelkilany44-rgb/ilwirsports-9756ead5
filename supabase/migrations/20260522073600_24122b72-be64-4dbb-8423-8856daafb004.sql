
-- Threads between two users (canonical ordering: user_a < user_b)
CREATE TABLE IF NOT EXISTS public.dm_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a uuid NOT NULL,
  user_b uuid NOT NULL,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dm_threads_user_order CHECK (user_a < user_b),
  CONSTRAINT dm_threads_no_self CHECK (user_a <> user_b),
  CONSTRAINT dm_threads_unique_pair UNIQUE (user_a, user_b)
);

CREATE INDEX IF NOT EXISTS dm_threads_user_a_idx ON public.dm_threads(user_a, last_message_at DESC);
CREATE INDEX IF NOT EXISTS dm_threads_user_b_idx ON public.dm_threads(user_b, last_message_at DESC);

ALTER TABLE public.dm_threads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Participants can view their threads"
  ON public.dm_threads FOR SELECT
  USING (auth.uid() = user_a OR auth.uid() = user_b);

-- Messages
CREATE TABLE IF NOT EXISTS public.dm_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.dm_threads(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  body text,
  media_url text,
  kind text NOT NULL DEFAULT 'text',
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dm_messages_thread_idx ON public.dm_messages(thread_id, created_at);

ALTER TABLE public.dm_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Participants can view thread messages"
  ON public.dm_messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.dm_threads t
      WHERE t.id = dm_messages.thread_id
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

CREATE POLICY "Participants can send messages"
  ON public.dm_messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1 FROM public.dm_threads t
      WHERE t.id = dm_messages.thread_id
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

CREATE POLICY "Senders can soft-delete their messages"
  ON public.dm_messages FOR UPDATE
  USING (auth.uid() = sender_id)
  WITH CHECK (auth.uid() = sender_id);

-- Reads
CREATE TABLE IF NOT EXISTS public.dm_reads (
  thread_id uuid NOT NULL REFERENCES public.dm_threads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, user_id)
);

ALTER TABLE public.dm_reads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Participants can view reads"
  ON public.dm_reads FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.dm_threads t
      WHERE t.id = dm_reads.thread_id
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

CREATE POLICY "Users can upsert their own reads"
  ON public.dm_reads FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own reads"
  ON public.dm_reads FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Bump last_message_at on new message
CREATE OR REPLACE FUNCTION public.dm_touch_thread()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.dm_threads
    SET last_message_at = NEW.created_at
    WHERE id = NEW.thread_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dm_messages_touch_thread ON public.dm_messages;
CREATE TRIGGER dm_messages_touch_thread
AFTER INSERT ON public.dm_messages
FOR EACH ROW EXECUTE FUNCTION public.dm_touch_thread();

-- Helper: get or create a thread between auth.uid() and other_user
CREATE OR REPLACE FUNCTION public.get_or_create_dm_thread(other_user uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  a uuid;
  b uuid;
  tid uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF other_user IS NULL OR other_user = me THEN
    RAISE EXCEPTION 'Invalid recipient';
  END IF;
  IF me < other_user THEN a := me; b := other_user;
  ELSE a := other_user; b := me;
  END IF;

  SELECT id INTO tid FROM public.dm_threads WHERE user_a = a AND user_b = b;
  IF tid IS NOT NULL THEN
    RETURN tid;
  END IF;
  INSERT INTO public.dm_threads (user_a, user_b) VALUES (a, b) RETURNING id INTO tid;
  RETURN tid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_dm_thread(uuid) TO authenticated;

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.dm_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.dm_reads;
