-- T070 only: exact R23-R2 manual-proof RPC and restrictive policies.
-- Candidate source for joint review; do not execute or install as migration.
-- Requires the separate reviewed Agent02 checkout creation authority, exact same-order
-- cross-rail lock, storage preimages and authorized disposable validation.
SET lock_timeout='4s';
SET statement_timeout='30s';
-- Manual proof, one pending claim under the same row lock as WhatsApp/HitPay.
-- Storage policies below prevent mutable proof bytes after initial upload.
CREATE FUNCTION public.submit_store_duitnow_proof_v1(p_order_id uuid,p_actor uuid,p_path text,p_quote_hash text,p_allow_create boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.orders%ROWTYPE; p public.payments%ROWTYPE; n integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 IF p_actor IS NULL OR p_order_id IS NULL OR p_path IS NULL OR p_path !~ ('^'||p_actor::text||'/'||p_order_id::text||'-[0-9]{1,20}\.(png|jpe?g|heic|heif)$') THEN
   RAISE EXCEPTION 'invalid_receipt_path';
 END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.user_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE='42501'; END IF;
 IF coalesce(p_quote_hash,'') !~ '^[a-f0-9]{64}$' OR o.commerce_quote->>'quote_hash' IS DISTINCT FROM p_quote_hash
    OR o.commerce_quote->>'grand_total_cents' IS DISTINCT FROM o.total_cents::text
    OR o.commerce_quote->>'currency' IS DISTINCT FROM o.currency OR o.total_cents<=0 THEN
   RAISE EXCEPTION 'order_quote_mismatch';
 END IF;
 IF p_allow_create IS NULL THEN RAISE EXCEPTION 'invalid_proof_intent'; END IF;
 SELECT count(*) INTO n FROM public.payments WHERE order_id=p_order_id AND provider::text='duitnow';
 IF n>1 THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
 IF n=1 THEN
   SELECT * INTO p FROM public.payments WHERE order_id=p_order_id AND provider::text='duitnow' FOR UPDATE;
   IF p.provider_ref IS DISTINCT FROM p_path OR p.user_id IS DISTINCT FROM p_actor
      OR p.amount_cents IS DISTINCT FROM o.total_cents OR p.currency IS DISTINCT FROM o.currency
      OR p.status::text NOT IN ('pending_review','succeeded') THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.store_audit_log a WHERE a.actor=p_actor AND a.entity='payments' AND a.entity_id=p.id AND a.action='duitnow_receipt_submitted' AND a.after->>'order_id'=o.id::text AND a.after->>'receipt_path'=p_path AND a.after->>'quote_hash'=p_quote_hash) THEN RAISE EXCEPTION 'proof_audit_unverified'; END IF;
   IF EXISTS(SELECT 1 FROM public.store_payment_attempts WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id AND id<>p.id) THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
   RETURN jsonb_build_object('payment_id',p.id,'order_id',o.id,'actor_id',p_actor,'receipt_path',p_path,'created',false,'payment_status',p.status::text,'order_status',o.status::text);
 END IF;
 IF NOT p_allow_create THEN RETURN jsonb_build_object('state','absent','order_id',o.id,'actor_id',p_actor); END IF;
 -- Historical lookup remains read-only for every mode; only live may create.
 IF o.payment_mode IS DISTINCT FROM 'live' THEN RAISE EXCEPTION 'MANUAL_STORE_PAYMENT_MODE_NOT_LIVE'; END IF;
 IF o.status::text <> 'pending' OR o.reservation_released IS DISTINCT FROM false
    OR o.reservation_expires_at IS NULL OR o.reservation_expires_at<=now() THEN RAISE EXCEPTION 'order_not_payable'; END IF;
 IF EXISTS(SELECT 1 FROM public.store_payment_attempts WHERE order_id=o.id)
    OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id)
    OR EXISTS(SELECT 1 FROM public.payments WHERE provider_ref=p_path AND order_id IS DISTINCT FROM o.id) THEN
   RAISE EXCEPTION 'payment_reconciliation_required';
 END IF;
 PERFORM 1 FROM storage.objects WHERE bucket_id='manual-payments' AND name=p_path
   AND (metadata->>'size') ~ '^[0-9]{1,12}$' AND (metadata->>'size')::bigint BETWEEN 1 AND 10485760 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'receipt_object_missing'; END IF;
 INSERT INTO public.payments(user_id,order_id,provider,provider_ref,amount_cents,currency,status)
 VALUES(p_actor,o.id,'duitnow',p_path,o.total_cents,o.currency,'pending_review') RETURNING * INTO p;
 UPDATE public.orders SET status='pending_review' WHERE id=o.id;
 INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after)
 VALUES(p_actor,'duitnow_receipt_submitted','payments',p.id,jsonb_build_object('order_status','pending'),
   jsonb_build_object('order_id',o.id,'payment_status','pending_review','receipt_path',p_path,'quote_hash',p_quote_hash));
 RETURN jsonb_build_object('payment_id',p.id,'order_id',o.id,'actor_id',p_actor,'receipt_path',p_path,'created',true,'payment_status','pending_review','order_status','pending_review');
END; $$;
REVOKE ALL ON FUNCTION public.submit_store_duitnow_proof_v1(uuid,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_store_duitnow_proof_v1(uuid,uuid,text,text,boolean) TO service_role;
-- Competition receipt compatibility: exact same-order claim; no legacy direct writer.
CREATE FUNCTION public.submit_competition_duitnow_proof_v1(p_order_id uuid,p_actor uuid,p_path text,p_allow_create boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.orders%ROWTYPE; p public.payments%ROWTYPE; e public.order_entitlements%ROWTYPE; n integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server_only' USING ERRCODE='42501'; END IF;
 IF p_actor IS NULL OR p_order_id IS NULL OR p_path IS NULL OR p_path !~ ('^'||p_actor::text||'/'||p_order_id::text||'-[0-9]{1,20}\.(png|jpe?g|heic|heif)$') THEN
   RAISE EXCEPTION 'invalid_receipt_path';
 END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.user_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE='42501'; END IF;
 -- Never accept a Store order (including a historical quote-less merchandise order).
 IF o.commerce_quote IS NOT NULL OR EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id)
    OR o.total_cents IS NULL OR o.total_cents<=0 OR coalesce(o.currency,'')='' THEN
   RAISE EXCEPTION 'competition_order_unverified';
 END IF;
 SELECT * INTO e FROM public.order_entitlements WHERE order_id=o.id FOR UPDATE;
 IF NOT FOUND OR e.kind NOT IN ('flex_entry','league_entry','tournament_entry')
    OR e.user_id IS DISTINCT FROM p_actor OR e.amount_cents IS DISTINCT FROM o.total_cents
    OR e.currency IS DISTINCT FROM o.currency THEN RAISE EXCEPTION 'competition_order_unverified'; END IF;
 IF p_allow_create IS NULL THEN RAISE EXCEPTION 'invalid_proof_intent'; END IF;
 SELECT count(*) INTO n FROM public.payments WHERE order_id=p_order_id AND provider::text='duitnow';
 IF n>1 THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
 IF n=1 THEN
   SELECT * INTO p FROM public.payments WHERE order_id=p_order_id AND provider::text='duitnow' FOR UPDATE;
   IF p.provider_ref IS DISTINCT FROM p_path OR p.user_id IS DISTINCT FROM p_actor
      OR p.amount_cents IS DISTINCT FROM o.total_cents OR p.currency IS DISTINCT FROM o.currency
      OR p.status::text NOT IN ('pending_review','succeeded') THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.store_audit_log a WHERE a.actor=p_actor AND a.entity='payments' AND a.entity_id=p.id AND a.action='competition_duitnow_receipt_submitted' AND a.after->>'order_id'=o.id::text AND a.after->>'receipt_path'=p_path AND a.after->>'entitlement_id'=e.id::text AND a.after->>'amount_cents'=o.total_cents::text AND a.after->>'currency'=o.currency) THEN RAISE EXCEPTION 'proof_audit_unverified'; END IF;
   IF EXISTS(SELECT 1 FROM public.store_payment_attempts WHERE order_id=o.id) OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id AND id<>p.id) THEN RAISE EXCEPTION 'payment_reconciliation_required'; END IF;
   RETURN jsonb_build_object('payment_id',p.id,'order_id',o.id,'actor_id',p_actor,'receipt_path',p_path,'created',false,'payment_status',p.status::text,'order_status',o.status::text);
 END IF;
 IF NOT p_allow_create THEN RETURN jsonb_build_object('state','absent','order_id',o.id,'actor_id',p_actor); END IF;
 IF e.state IS DISTINCT FROM 'pending' OR o.status::text <> 'pending' OR o.reservation_released IS DISTINCT FROM false
    OR o.reservation_expires_at IS NULL OR o.reservation_expires_at<=now() THEN RAISE EXCEPTION 'order_not_payable'; END IF;
 IF EXISTS(SELECT 1 FROM public.store_payment_attempts WHERE order_id=o.id)
    OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id)
    OR EXISTS(SELECT 1 FROM public.payments WHERE provider_ref=p_path AND order_id IS DISTINCT FROM o.id) THEN
   RAISE EXCEPTION 'payment_reconciliation_required';
 END IF;
 PERFORM 1 FROM storage.objects WHERE bucket_id='manual-payments' AND name=p_path
   AND (metadata->>'size') ~ '^[0-9]{1,12}$' AND (metadata->>'size')::bigint BETWEEN 1 AND 10485760 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'receipt_object_missing'; END IF;
 INSERT INTO public.payments(user_id,order_id,provider,provider_ref,amount_cents,currency,status)
 VALUES(p_actor,o.id,'duitnow',p_path,o.total_cents,o.currency,'pending_review') RETURNING * INTO p;
 UPDATE public.orders SET status='pending_review' WHERE id=o.id;
 INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after)
 VALUES(p_actor,'competition_duitnow_receipt_submitted','payments',p.id,jsonb_build_object('order_status','pending'),
   jsonb_build_object('order_id',o.id,'payment_status','pending_review','receipt_path',p_path,'entitlement_id',e.id,'amount_cents',o.total_cents,'currency',o.currency));
 RETURN jsonb_build_object('payment_id',p.id,'order_id',o.id,'actor_id',p_actor,'receipt_path',p_path,'created',true,'payment_status','pending_review','order_status','pending_review');
END; $$;
REVOKE ALL ON FUNCTION public.submit_competition_duitnow_proof_v1(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_competition_duitnow_proof_v1(uuid,uuid,text,boolean) TO service_role;
-- Existing permissive own-payment INSERT policy must not bypass quoted-order authority.
CREATE POLICY store_quoted_payment_server_only_insert ON public.payments AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK (NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id=payments.order_id AND o.commerce_quote IS NOT NULL));
-- The old authenticated competition receipt writer must not bypass the new claim.
-- Other domains/providers keep their existing policies.
CREATE POLICY competition_duitnow_server_only_insert ON public.payments AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK (provider::text <> 'duitnow' OR NOT EXISTS (
   SELECT 1 FROM public.order_entitlements e WHERE e.order_id=payments.order_id
      AND e.kind IN ('flex_entry','league_entry','tournament_entry')));
-- Store receipt object names are single folder + order uuid + suffix. Do not
-- disturb existing session proof policies. Storage admin paths need review.
CREATE POLICY store_proof_immutable_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (NOT (bucket_id='manual-payments' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-[0-9]+\.(png|jpe?g|heic|heif)$'))
 WITH CHECK (NOT (bucket_id='manual-payments' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-[0-9]+\.(png|jpe?g|heic|heif)$'));
CREATE POLICY store_proof_immutable_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
 USING (NOT (bucket_id='manual-payments' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-[0-9]+\.(png|jpe?g|heic|heif)$'));

RESET statement_timeout;
RESET lock_timeout;
