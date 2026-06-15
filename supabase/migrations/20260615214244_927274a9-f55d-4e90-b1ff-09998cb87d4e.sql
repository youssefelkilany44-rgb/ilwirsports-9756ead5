
-- 1. Allow new 'abandoned' status (additive)
ALTER TABLE public.membership_billing_intents
  DROP CONSTRAINT IF EXISTS membership_billing_intents_status_check;
ALTER TABLE public.membership_billing_intents
  ADD CONSTRAINT membership_billing_intents_status_check
  CHECK (status = ANY (ARRAY['pending','completed','failed','cancelled','abandoned']));

-- 2. Auto-expire stale pendings (>30 min old, never completed).
--    Safe global SECURITY DEFINER: only flips pending→abandoned past TTL.
CREATE OR REPLACE FUNCTION public.expire_stale_billing_intents()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.membership_billing_intents
     SET status = 'abandoned', updated_at = now()
   WHERE status = 'pending'
     AND created_at < now() - INTERVAL '30 minutes';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.expire_stale_billing_intents() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.expire_stale_billing_intents() TO authenticated, service_role;

-- 3. Replace my_billing_history: completed receipts + at most 1 recent pending.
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
  -- self-clean stale rows on read
  PERFORM public.expire_stale_billing_intents();

  RETURN QUERY
  WITH base AS (
    SELECT i.id, 'intent'::text AS source, i.tier::text AS tier, i.cycle,
           i.amount_cents, i.currency, i.status, i.provider::text AS provider,
           i.provider_ref AS reference, i.created_at AS occurred_at
      FROM public.membership_billing_intents i
     WHERE i.user_id = auth.uid()
  ),
  completed AS (
    SELECT * FROM base WHERE status = 'completed'
  ),
  recent_pending AS (
    SELECT * FROM base
     WHERE status = 'pending'
       AND occurred_at > now() - INTERVAL '30 minutes'
     ORDER BY occurred_at DESC
     LIMIT 1
  )
  SELECT * FROM completed
  UNION ALL
  SELECT * FROM recent_pending
  ORDER BY occurred_at DESC
  LIMIT GREATEST(_limit, 1);
END;
$$;
REVOKE ALL ON FUNCTION public.my_billing_history(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_billing_history(integer) TO authenticated, service_role;

-- 4. Admin-only reset: hard-cancel every tier for a given user (testing).
CREATE OR REPLACE FUNCTION public.admin_reset_test_membership(_user_id uuid, _note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t membership_tier;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  FOREACH t IN ARRAY ARRAY['plus','pro','elite']::membership_tier[]
  LOOP
    PERFORM public.admin_revoke_membership(_user_id, t, true, COALESCE(_note, 'admin test reset'));
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_reset_test_membership(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_test_membership(uuid, text) TO authenticated, service_role;
