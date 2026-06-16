ALTER TABLE public.session_chat_reads REPLICA IDENTITY FULL;
DO $$ BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.session_chat_reads;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;