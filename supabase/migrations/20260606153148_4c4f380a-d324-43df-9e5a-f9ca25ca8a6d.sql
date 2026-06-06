
-- Lock down Supabase Realtime channels: only authenticated users can
-- read/write broadcast/presence messages. This is the table that
-- powers `supabase.channel(...)` broadcast + presence + the new
-- realtime authorization model. Postgres CDC ("postgres_changes")
-- continues to be governed by RLS on the underlying public tables.
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read realtime channels" ON realtime.messages;
CREATE POLICY "Authenticated can read realtime channels"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated can write realtime channels" ON realtime.messages;
CREATE POLICY "Authenticated can write realtime channels"
  ON realtime.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (true);
