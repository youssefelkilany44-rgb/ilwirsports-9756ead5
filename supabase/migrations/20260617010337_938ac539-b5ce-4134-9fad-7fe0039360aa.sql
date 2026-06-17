ALTER TABLE public.session_chat_messages
  ADD COLUMN IF NOT EXISTS reply_to_id uuid NULL
  REFERENCES public.session_chat_messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS session_chat_messages_reply_to_id_idx
  ON public.session_chat_messages(reply_to_id)
  WHERE reply_to_id IS NOT NULL;