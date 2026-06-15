CREATE OR REPLACE FUNCTION public.my_billing_history(_limit integer DEFAULT 50)
RETURNS TABLE(
  id uuid, source text, tier text, cycle text,
  amount_cents integer, currency text, status text, provider text,
  reference text, occurred_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.expire_stale_billing_intents();

  RETURN QUERY
  WITH base AS (
    SELECT i.id           AS b_id,
           'intent'::text AS b_source,
           i.tier::text   AS b_tier,
           i.cycle        AS b_cycle,
           i.amount_cents AS b_amount_cents,
           i.currency     AS b_currency,
           i.status       AS b_status,
           i.provider::text AS b_provider,
           i.provider_ref AS b_reference,
           i.created_at   AS b_occurred_at
      FROM public.membership_billing_intents i
     WHERE i.user_id = auth.uid()
  ),
  completed AS (
    SELECT b.* FROM base b WHERE b.b_status = 'completed'
  ),
  recent_pending AS (
    SELECT b.* FROM base b
     WHERE b.b_status = 'pending'
       AND b.b_occurred_at > now() - INTERVAL '30 minutes'
     ORDER BY b.b_occurred_at DESC
     LIMIT 1
  ),
  merged AS (
    SELECT * FROM completed
    UNION ALL
    SELECT * FROM recent_pending
  )
  SELECT m.b_id, m.b_source, m.b_tier, m.b_cycle,
         m.b_amount_cents, m.b_currency, m.b_status, m.b_provider,
         m.b_reference, m.b_occurred_at
    FROM merged m
   ORDER BY m.b_occurred_at DESC
   LIMIT GREATEST(_limit, 1);
END;
$$;
REVOKE ALL ON FUNCTION public.my_billing_history(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_billing_history(integer) TO authenticated, service_role;