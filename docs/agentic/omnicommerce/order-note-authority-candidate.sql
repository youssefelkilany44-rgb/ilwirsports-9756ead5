-- Spec038: append-only order notes, atomic audit and exact operation receipt.
-- Agent05 reserves a unique forward migration and coordinates source release.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE FUNCTION public.append_merchant_order_note_v1(p_actor uuid,p_order uuid,p_operation uuid,p_body text,p_internal boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n public.order_notes%ROWTYPE; a public.store_audit_log%ROWTYPE; k text; created boolean:=false;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_actor IS NULL OR NOT coalesce(public.has_role(p_actor,'admin') OR public.has_role(p_actor,'super_admin') OR public.has_role(p_actor,'store_manager'),false) THEN
  RAISE EXCEPTION 'ORDER_NOTE_FORBIDDEN' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.user_roles WHERE user_id=p_actor AND role IN ('admin'::public.app_role,'super_admin'::public.app_role,'store_manager'::public.app_role) ORDER BY id FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOTE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'ORDER_NOTE_ISOLATION_UNSUPPORTED'; END IF;
 IF p_order IS NULL OR p_operation IS NULL OR p_internal IS NULL OR p_body IS NULL OR char_length(p_body)>2000 OR p_body !~ '[^[:space:]]' THEN
  RAISE EXCEPTION 'ORDER_NOTE_INVALID' USING ERRCODE='22023';
 END IF;
 k:='order-note:v1:'||p_operation::text;
 PERFORM pg_advisory_xact_lock(hashtextextended(k,0));
 SELECT * INTO n FROM public.order_notes WHERE id=p_operation;
 IF FOUND THEN
  SELECT * INTO a FROM public.store_audit_log WHERE idempotency_key=k;
  IF NOT FOUND OR a.actor IS DISTINCT FROM p_actor OR a.action IS DISTINCT FROM 'store.order_note_added' OR a.entity IS DISTINCT FROM 'orders' OR a.entity_id IS DISTINCT FROM p_order OR
   n.author_id IS DISTINCT FROM p_actor OR n.order_id IS DISTINCT FROM p_order OR n.body IS DISTINCT FROM p_body OR n.is_internal IS DISTINCT FROM p_internal OR
   a.after IS DISTINCT FROM jsonb_build_object('note_id',n.id,'is_internal',n.is_internal) THEN
   RAISE EXCEPTION 'ORDER_NOTE_IDEMPOTENCY_CONFLICT' USING ERRCODE='22023';
  END IF;
 ELSE
  PERFORM 1 FROM public.orders WHERE id=p_order FOR KEY SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOTE_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  -- A public note must never disclose a staff member's private email or metadata.
  INSERT INTO public.order_notes(id,order_id,author_id,author_name,body,is_internal)
   VALUES(p_operation,p_order,p_actor,'ILWIR staff',p_body,p_internal) RETURNING * INTO n;
  INSERT INTO public.store_audit_log(actor,action,entity,entity_id,after,idempotency_key)
   VALUES(p_actor,'store.order_note_added','orders',p_order,jsonb_build_object('note_id',n.id,'is_internal',n.is_internal),k) RETURNING * INTO a;
  created:=true;
 END IF;
 RETURN jsonb_build_object('note_id',n.id,'order_id',n.order_id,'audit_id',a.id,'is_internal',n.is_internal,'created_at',n.created_at,'replayed',NOT created);
END $$;
REVOKE ALL ON FUNCTION public.append_merchant_order_note_v1(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.append_merchant_order_note_v1(uuid,uuid,uuid,text,boolean) TO service_role;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.order_notes FROM PUBLIC,anon,authenticated,service_role;
DROP POLICY IF EXISTS "order notes admin all" ON public.order_notes;
CREATE POLICY "order notes staff read" ON public.order_notes FOR SELECT TO authenticated USING
 (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'store_manager'));
-- Re-establish the exact customer predicate, rather than assume an old policy survived.
DROP POLICY IF EXISTS "order notes customer read own" ON public.order_notes;
CREATE POLICY "order notes customer read own" ON public.order_notes FOR SELECT TO authenticated USING
 (is_internal IS FALSE AND EXISTS(SELECT 1 FROM public.orders o WHERE o.id=order_notes.order_id AND o.user_id=auth.uid()));
GRANT SELECT ON public.order_notes TO authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
