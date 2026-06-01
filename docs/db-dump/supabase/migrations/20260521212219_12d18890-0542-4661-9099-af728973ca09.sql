CREATE TABLE IF NOT EXISTS public.session_dm_reads (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL,
  reader_user_id UUID NOT NULL,
  peer_user_id UUID NOT NULL,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, reader_user_id, peer_user_id)
);

CREATE INDEX IF NOT EXISTS idx_session_dm_reads_thread
  ON public.session_dm_reads (session_id, reader_user_id, peer_user_id);

ALTER TABLE public.session_dm_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dm_reads_self_select" ON public.session_dm_reads;
DROP POLICY IF EXISTS "dm_reads_self_insert" ON public.session_dm_reads;
DROP POLICY IF EXISTS "dm_reads_self_update" ON public.session_dm_reads;
DROP POLICY IF EXISTS "dm_reads_peer_select" ON public.session_dm_reads;

CREATE POLICY "dm_reads_self_select" ON public.session_dm_reads
  FOR SELECT TO authenticated USING (reader_user_id = auth.uid());
CREATE POLICY "dm_reads_self_insert" ON public.session_dm_reads
  FOR INSERT TO authenticated WITH CHECK (reader_user_id = auth.uid());
CREATE POLICY "dm_reads_self_update" ON public.session_dm_reads
  FOR UPDATE TO authenticated USING (reader_user_id = auth.uid())
  WITH CHECK (reader_user_id = auth.uid());
CREATE POLICY "dm_reads_peer_select" ON public.session_dm_reads
  FOR SELECT TO authenticated USING (peer_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.tg_session_dm_reads_touch()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_session_dm_reads_updated_at ON public.session_dm_reads;
CREATE TRIGGER trg_session_dm_reads_updated_at
BEFORE UPDATE ON public.session_dm_reads
FOR EACH ROW EXECUTE FUNCTION public.tg_session_dm_reads_touch();

ALTER TABLE public.session_dm_reads REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.session_dm_reads;