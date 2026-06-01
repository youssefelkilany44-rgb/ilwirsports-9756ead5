ALTER TABLE public.session_chat_messages REPLICA IDENTITY FULL;
CREATE INDEX IF NOT EXISTS idx_chat_session_created ON public.session_chat_messages(session_id, created_at DESC);