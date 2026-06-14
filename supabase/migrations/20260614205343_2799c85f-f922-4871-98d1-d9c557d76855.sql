
CREATE OR REPLACE FUNCTION public.process_membership_grace()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _n int;
BEGIN
  UPDATE public.memberships
     SET status = 'cancelled',
         updated_at = now()
   WHERE status = 'past_due'
     AND period_end IS NOT NULL
     AND period_end < now();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;
