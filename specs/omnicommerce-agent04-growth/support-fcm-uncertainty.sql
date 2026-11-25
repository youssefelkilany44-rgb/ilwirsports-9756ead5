-- Agent05 forward migration candidate; requires support_delivery_outbox and
-- push-delivery-receipts for registration CAS. No messages are sent here.
BEGIN;
SET LOCAL lock_timeout='8s';
CREATE OR REPLACE FUNCTION public.claim_support_deliveries()
RETURNS SETOF public.support_delivery_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 -- The legacy outbox has no per-device provider idempotency. A dead push
 -- worker cannot prove that it did not submit, so its lease is never retried.
 UPDATE public.support_delivery_jobs SET status='failed',last_error='support_fcm_outcome_uncertain'
  WHERE channel='push' AND status='sending' AND (lease_until IS NULL OR lease_until<=clock_timestamp());
 UPDATE public.support_delivery_jobs SET status='failed',last_error='attempt_limit'
  WHERE attempts>=5 AND status IN ('queued','sending') AND coalesce(lease_until,now())<=now();
 RETURN QUERY WITH due AS (
  SELECT id FROM public.support_delivery_jobs WHERE attempts<5 AND next_attempt_at<=now()
  AND (status='queued' OR (channel='email' AND status='sending' AND lease_until<now()))
  ORDER BY next_attempt_at,id FOR UPDATE SKIP LOCKED LIMIT 5
 ) UPDATE public.support_delivery_jobs j SET status='sending',attempts=attempts+1,
  lease_id=gen_random_uuid(),lease_until=now()+interval '5 minutes'
  FROM due WHERE j.id=due.id RETURNING j.*;
END $$;
REVOKE ALL ON FUNCTION public.claim_support_deliveries() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_support_deliveries() TO service_role;
COMMIT;
