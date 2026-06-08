UPDATE public.feature_flags
SET enabled = false,
    status = 'coming_soon',
    title = COALESCE(title, 'Clubs'),
    message = COALESCE(message, 'Clubs are being refined.'),
    updated_at = now()
WHERE key = 'clubs';

DROP POLICY IF EXISTS "clubs delete owner/admin" ON public.clubs;
DROP POLICY IF EXISTS "clubs delete owner" ON public.clubs;
DROP POLICY IF EXISTS "clubs delete own only" ON public.clubs;
DROP POLICY IF EXISTS "clubs delete own allow" ON public.clubs;
DROP POLICY IF EXISTS "clubs delete own guard" ON public.clubs;

CREATE POLICY "clubs delete own allow"
  ON public.clubs
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

CREATE POLICY "clubs delete own guard"
  ON public.clubs
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());