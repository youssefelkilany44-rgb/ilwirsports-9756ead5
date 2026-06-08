-- Allow postgres to manipulate sandbox_exec-owned objects
GRANT sandbox_exec TO postgres;

-- 1) Reassign ownership of all sandbox_exec-owned tables in public to postgres,
--    and restore Data API grants in one pass.
DO $$
DECLARE
    tbl record;
BEGIN
    FOR tbl IN
        SELECT c.relname AS table_name
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relkind = 'r'
           AND c.relowner::regrole::text = 'sandbox_exec'
    LOOP
        EXECUTE format('ALTER TABLE public.%I OWNER TO postgres', tbl.table_name);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl.table_name);
        EXECUTE format('GRANT ALL ON public.%I TO service_role', tbl.table_name);
    END LOOP;
END;
$$;

-- 2) Restore missing policies on player_shares (was wiped to zero policies)
ALTER TABLE public.player_shares ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "player_shares_select_own_or_session" ON public.player_shares;
CREATE POLICY "player_shares_select_own_or_session"
ON public.player_shares
FOR SELECT
TO authenticated
USING (
  sharer_user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.session_participants sp
    WHERE sp.session_id = player_shares.session_id
      AND sp.user_id = auth.uid()
  )
  OR public.has_role(auth.uid(), 'admin'::app_role)
);

DROP POLICY IF EXISTS "player_shares_insert_own" ON public.player_shares;
CREATE POLICY "player_shares_insert_own"
ON public.player_shares
FOR INSERT
TO authenticated
WITH CHECK (sharer_user_id = auth.uid());

DROP POLICY IF EXISTS "player_shares_update_own" ON public.player_shares;
CREATE POLICY "player_shares_update_own"
ON public.player_shares
FOR UPDATE
TO authenticated
USING (sharer_user_id = auth.uid())
WITH CHECK (sharer_user_id = auth.uid());

DROP POLICY IF EXISTS "player_shares_delete_own" ON public.player_shares;
CREATE POLICY "player_shares_delete_own"
ON public.player_shares
FOR DELETE
TO authenticated
USING (sharer_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));
