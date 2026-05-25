
-- =========================================
-- DM extras: reactions, media metadata, storage bucket
-- =========================================

-- 1. Extra metadata columns on dm_messages (image dims, audio duration, mime)
ALTER TABLE public.dm_messages
  ADD COLUMN IF NOT EXISTS media_mime text,
  ADD COLUMN IF NOT EXISTS media_duration_ms integer,
  ADD COLUMN IF NOT EXISTS media_width integer,
  ADD COLUMN IF NOT EXISTS media_height integer;

-- 2. Reactions table
CREATE TABLE IF NOT EXISTS public.dm_message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.dm_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dm_reactions_unique UNIQUE (message_id, user_id, emoji),
  CONSTRAINT dm_reactions_emoji_len CHECK (char_length(emoji) BETWEEN 1 AND 16)
);

CREATE INDEX IF NOT EXISTS dm_message_reactions_msg_idx
  ON public.dm_message_reactions(message_id);

ALTER TABLE public.dm_message_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can view reactions" ON public.dm_message_reactions;
CREATE POLICY "Participants can view reactions"
  ON public.dm_message_reactions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.dm_messages m
      JOIN public.dm_threads t ON t.id = m.thread_id
      WHERE m.id = dm_message_reactions.message_id
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

DROP POLICY IF EXISTS "Participants can add their own reactions" ON public.dm_message_reactions;
CREATE POLICY "Participants can add their own reactions"
  ON public.dm_message_reactions FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.dm_messages m
      JOIN public.dm_threads t ON t.id = m.thread_id
      WHERE m.id = dm_message_reactions.message_id
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

DROP POLICY IF EXISTS "Users can remove their own reactions" ON public.dm_message_reactions;
CREATE POLICY "Users can remove their own reactions"
  ON public.dm_message_reactions FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

ALTER PUBLICATION supabase_realtime ADD TABLE public.dm_message_reactions;

-- 3. Storage bucket for DM media (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('dm-media', 'dm-media', false)
ON CONFLICT (id) DO NOTHING;

-- Path convention: {thread_id}/{sender_id}/{filename}
-- Participants of thread_id can read; only sender can upload to their own folder.

DROP POLICY IF EXISTS "DM participants can read dm media" ON storage.objects;
CREATE POLICY "DM participants can read dm media"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'dm-media'
    AND EXISTS (
      SELECT 1 FROM public.dm_threads t
      WHERE t.id::text = (storage.foldername(name))[1]
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

DROP POLICY IF EXISTS "DM participants can upload to their folder" ON storage.objects;
CREATE POLICY "DM participants can upload to their folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'dm-media'
    AND auth.uid()::text = (storage.foldername(name))[2]
    AND EXISTS (
      SELECT 1 FROM public.dm_threads t
      WHERE t.id::text = (storage.foldername(name))[1]
        AND (auth.uid() = t.user_a OR auth.uid() = t.user_b)
    )
  );

DROP POLICY IF EXISTS "DM senders can delete their own media" ON storage.objects;
CREATE POLICY "DM senders can delete their own media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'dm-media'
    AND auth.uid()::text = (storage.foldername(name))[2]
  );
