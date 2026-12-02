-- R167b: Drop legacy permissive "reviews read" SELECT policy on public.reviews
-- so authenticated REST/Realtime clients only see status = 'visible' (or their own reviews).

SET lock_timeout = '8s';

DO $$
BEGIN
  DROP POLICY IF EXISTS "reviews read" ON public.reviews;
END $$;
