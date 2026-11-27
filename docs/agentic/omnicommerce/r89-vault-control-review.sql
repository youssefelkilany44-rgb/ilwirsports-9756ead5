-- R89 review-only Vault control recovery; derived from exact R45 and R79 target preimages. No customer payment acceptance or environment issuer.
-- R45 SINGLE FORWARD PAYMENT AUTHORITY + COMPANION: REVIEW ONLY, NOT A MIGRATION TO APPLY.
-- Project-owner D01-D07 approval recorded in issue #186 comment 7191923176.
-- Canonical tree 9e7ebd53a4ee4d9388b3c2528d98fd7961bc90c2.
-- Version unallocated. Actual installed definitions, owner, ACLs and dedicated issuer unverified.
-- Do not remove the stop block until A05/DB owner verify exact target and approve final bytes.
-- This file intentionally lives under docs, never under supabase/migrations.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='45s';
DO $review_only$ BEGIN
 RAISE EXCEPTION 'R43_REVIEW_ONLY_NO_EXECUTION_VERSION_OR_INSTALLED_PREIMAGES_NOT_APPROVED';
END $review_only$;

-- Git-derived canonical preimages ONLY. Actual DB comparison must occur under a separate scoped grant.
DO $history$ BEGIN
 IF current_user<>'postgres' OR (SELECT mode FROM public.hitpay_settings WHERE id=1) IS DISTINCT FROM 'sandbox' THEN RAISE EXCEPTION 'R89_TARGET_OR_MODE_DRIFT'; END IF;
 IF (SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version IN ('20261124223400','20261124223500','20261124223700','20261127154000'))<>4 THEN RAISE EXCEPTION 'R89_HISTORY_PREREQUISITES'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='ilwir_payment_readiness_issuer') OR to_regprocedure('public.admin_payment_readiness_v2()') IS NOT NULL OR to_regprocedure('public.admin_payment_configuration_authority_v2()') IS NOT NULL THEN RAISE EXCEPTION 'R89_AUTHORITY_DRIFT'; END IF;
 IF (SELECT count(*) FROM public.hitpay_secret_meta WHERE slot IN ('sandbox_api_key','sandbox_salt') AND set_at IS NOT NULL)<>2 THEN RAISE EXCEPTION 'R89_VAULT_PAIR_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND (state='idle in transaction' OR wait_event_type='Lock')) THEN RAISE EXCEPTION 'R89_BUSY'; END IF;
END $history$;


DO $preimages$ DECLARE x record; p record; BEGIN
 FOR x IN SELECT * FROM (VALUES
  ('admin_activate_store_duitnow_qr','7c9f44835f61854099c6da11f1476eaa',true),
  ('admin_confirm_product_payment_rails_v1','cefabc2a056d093dfd37bb505457af2d',true),
  ('admin_product_rail_snapshot_v1','3f68eb59c92c17029498cd6a2d6e36c4',true),
  ('admin_remove_store_duitnow_qr','a0fe4795c3f93c1dac704cb65934ba68',true),
  ('admin_set_product_payment_rails_atomic','565ab1b639d7384ca799fb49b1a131af',true),
  ('admin_update_domain_rule','9ecd05c9464b0fb869c99190d3829c41',true),
  ('admin_update_payment_rail','6ebeaeb279c2814326a9005d79340165',true),
  ('admin_update_whatsapp_duitnow','4536f90353d75354d1c7db44a878e6d9',true),
  ('confirm_store_product_mutation','d05aee376e483bce374363beadf88404',true),
  ('confirm_store_variant_packages','527dbc4b0079057f547bf786911e8592',true),
  ('confirm_store_variant_set','7cbdb03cdae0181b20acf99ff12c914b',true),
  ('get_public_payment_methods','a19656c541ba002b5870b6be871a5892',true),
  ('guard_paid_product_rails','f34f81dc3291780f238f5cfe8508cb5b',true),
  ('guard_paid_variant_rails','2c507e3bad4381acb02a97c0d71d32c5',true),
  ('guard_product_rail_authority_v1','73598c2f42e25e23b0d02f7f28f95b1b',false),
  ('hitpay_admin_set_mode','0fac440a5fdb2793419013e89069baad',true),
  ('hitpay_admin_set_secret','36e807be06f1d7752019c1089ea4103c',true),
  ('hitpay_config_revision_v1','ab79b6cb19d4069028b05dad325623e7',true),
  ('hitpay_confirm_config_v1','8bee0a9f6badc69f49d761116f94cd71',true),
  ('mcp_confirm_merch_kit_prices','c1e540b4ee1a7c995a7696ac2f267318',true),
  ('publish_product_atomic','fd42fb1414333c2b55485d5b8b91b57e',true),
  ('rollback_store_version','385202ca636ed33a6f2afb4bb486eb81',true),
  ('sync_public_payment_methods','48d651935c95b07fd2332cd2c4dc5315',true)
 ) v(name,body_md5,secdef) LOOP
 IF (SELECT count(*) FROM pg_proc f WHERE f.pronamespace='public'::regnamespace AND f.proname=x.name)<>1 THEN RAISE EXCEPTION 'PAYMENT_FUNCTION_OVERLOAD_DRIFT %',x.name; END IF;
 SELECT f.prosrc,f.prosecdef,f.proowner INTO STRICT p FROM pg_proc f WHERE f.pronamespace='public'::regnamespace AND f.proname=x.name;
 IF md5(p.prosrc)<>x.body_md5 OR p.prosecdef IS DISTINCT FROM x.secdef OR pg_get_userbyid(p.proowner)<>current_user THEN RAISE EXCEPTION 'PAYMENT_FUNCTION_PREIMAGE_OR_OWNER_DRIFT %',x.name; END IF;
 END LOOP;
END $preimages$;



-- New private state; do not rewrite any historical settings, products or receipts.
CREATE TABLE public.payment_authority_epoch_v2(id integer PRIMARY KEY CHECK(id=1),epoch bigint NOT NULL CHECK(epoch>=0));
INSERT INTO public.payment_authority_epoch_v2 VALUES(1,0);
CREATE TABLE public.payment_fallback_evidence_v2(
 mode text PRIMARY KEY CHECK(mode IN ('sandbox','live')),revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{32}$'),
 issuer text NOT NULL,evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[a-f0-9]{64}$'),
 issued_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 CHECK(isfinite(issued_at) AND isfinite(expires_at) AND expires_at>issued_at AND expires_at<=issued_at+interval '24 hours'));
CREATE TABLE public.payment_authority_context_v2(
 xid bigint PRIMARY KEY,scope text NOT NULL CHECK(scope IN ('config','product')),actor uuid NOT NULL,
 target uuid,operation_key text NOT NULL,request jsonb NOT NULL);
CREATE TABLE public.payment_authority_receipts_v2(
 scope text NOT NULL CHECK(scope IN ('config','product')),operation_key text NOT NULL,
 actor uuid NOT NULL,target uuid,request jsonb NOT NULL,result jsonb NOT NULL,
 PRIMARY KEY(scope,operation_key));
ALTER TABLE public.payment_authority_epoch_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_fallback_evidence_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_authority_context_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_authority_receipts_v2 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_authority_epoch_v2,public.payment_fallback_evidence_v2,public.payment_authority_context_v2,public.payment_authority_receipts_v2 FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE public.hitpay_settings ALTER COLUMN hitpay_enabled SET DEFAULT false,
 ALTER COLUMN whatsapp_enabled SET DEFAULT false, ALTER COLUMN duitnow_enabled SET DEFAULT false,
 ALTER COLUMN domain_rules SET DEFAULT '{}'::jsonb;
ALTER TABLE public.products ALTER COLUMN payment_rails SET DEFAULT '{"hitpay":false,"whatsapp":false,"duitnow":false}'::jsonb;

CREATE FUNCTION public._payment_authority_lock_v2() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'PAYMENT_READ_COMMITTED_REQUIRED' USING ERRCODE='25000'; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.payment.authority.v2',0)) THEN
  RAISE EXCEPTION 'PAYMENT_AUTHORITY_BUSY_RETRY' USING ERRCODE='55P03';
 END IF;
END $$;
CREATE FUNCTION public._payment_admin_v2(a uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT a IS NOT NULL AND (public.has_role(a,'admin'::public.app_role) IS TRUE OR public.has_role(a,'super_admin'::public.app_role) IS TRUE)
$$;
CREATE FUNCTION public._payment_staff_v2(a uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public._payment_admin_v2(a) OR (a IS NOT NULL AND public.has_role(a,'store_manager'::public.app_role) IS TRUE)
$$;
CREATE FUNCTION public._payment_rail_shape_v2(r jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN jsonb_typeof(r)='object' THEN coalesce(jsonb_typeof(r->'hitpay')='boolean' AND jsonb_typeof(r->'whatsapp')='boolean'
  AND jsonb_typeof(r->'duitnow')='boolean' AND r-'hitpay'-'whatsapp'-'duitnow'='{}'::jsonb,false) ELSE false END
$$;
CREATE FUNCTION public._payment_locked_v2(k text,d text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(k='power_up' OR d='account_unlock',false)
$$;
CREATE FUNCTION public._payment_rails_reduction_v2(oldr jsonb,newr jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT public._payment_rail_shape_v2(oldr) AND public._payment_rail_shape_v2(newr)
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['hitpay','whatsapp','duitnow']) AS q(rail)
  WHERE newr->q.rail='true'::jsonb AND oldr->q.rail IS DISTINCT FROM 'true'::jsonb)
$$;
CREATE FUNCTION public._payment_vault_ready_v2(m text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb;
BEGIN
 IF m IS NULL OR m NOT IN ('sandbox','live') THEN RETURN false; END IF;
 c:=public.hitpay_runtime_credentials(m);
 RETURN coalesce(jsonb_typeof(c)='object' AND nullif(btrim(c->>'api_key'),'') IS NOT NULL AND nullif(btrim(c->>'salt'),'') IS NOT NULL
   AND (SELECT count(*) FROM public.hitpay_secret_meta WHERE slot IN (m||'_api_key',m||'_salt') AND set_at IS NOT NULL)=2,false);
END $$;
CREATE FUNCTION public._payment_hitpay_ready_v2(m text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN RETURN public._payment_vault_ready_v2(m); END $$;
CREATE FUNCTION public._payment_whatsapp_ready_v2(s public.hitpay_settings) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(s.mode IN ('sandbox','live') AND s.whatsapp_enabled IS TRUE AND coalesce(s.whatsapp_number,'') ~ '^\+[1-9][0-9]{7,14}$'
   AND length(regexp_replace(coalesce(s.whatsapp_number,''),'[^0-9]','','g')) BETWEEN 10 AND 15,false)
$$;
CREATE FUNCTION public._payment_duitnow_ready_v2(s public.hitpay_settings) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(s.mode IN ('sandbox','live') AND s.duitnow_enabled IS TRUE
    AND nullif(btrim(s.duitnow_qr_image_url),'') IS NOT NULL AND nullif(btrim(s.duitnow_account_name),'') IS NOT NULL
    AND s.duitnow_qr_verified_at IS NOT NULL AND isfinite(s.duitnow_qr_verified_at) AND s.duitnow_qr_verified_at<=clock_timestamp()
    AND EXISTS(SELECT 1 FROM public.store_duitnow_qr_history h WHERE h.deactivated_at IS NULL AND h.activated_at=s.duitnow_qr_verified_at
      AND nullif(btrim(h.account_name),'') IS NOT DISTINCT FROM nullif(btrim(s.duitnow_account_name),'') AND h.verify_result->>'emv_sha256' ~ '^[0-9a-f]{64}$'),false)
$$;
CREATE FUNCTION public._payment_product_ready_v2(r jsonb,k text,d text) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.hitpay_settings%ROWTYPE; locked boolean:=public._payment_locked_v2(k,d);
BEGIN
 IF NOT public._payment_rail_shape_v2(r) THEN RETURN false; END IF;
 IF locked AND r<>'{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb THEN RETURN false; END IF;
 SELECT * INTO s FROM public.hitpay_settings WHERE id=1;
 IF NOT FOUND OR s.mode IS NULL OR s.mode NOT IN ('sandbox','live') OR jsonb_typeof(s.domain_rules) IS DISTINCT FROM 'object' OR NOT public._payment_rail_shape_v2(s.domain_rules->'store') THEN RETURN false; END IF;
 IF r->'hitpay'='true'::jsonb AND s.hitpay_enabled IS TRUE AND s.domain_rules->'store'->'hitpay'='true'::jsonb
    AND public._payment_hitpay_ready_v2(s.mode) THEN RETURN true; END IF;
 IF locked THEN RETURN false; END IF;
 IF r->'whatsapp'='true'::jsonb AND s.domain_rules->'store'->'whatsapp'='true'::jsonb AND public._payment_whatsapp_ready_v2(s) THEN RETURN true; END IF;
 IF r->'duitnow'='true'::jsonb AND s.domain_rules->'store'->'duitnow'='true'::jsonb AND public._payment_duitnow_ready_v2(s) THEN RETURN true; END IF;
 RETURN false;
END $$;
-- No environment issuer is installed or simulated during Vault-only control recovery.
-- No environment fallback evidence may be issued.
CREATE FUNCTION public._payment_authority_statement_v2() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN PERFORM public._payment_authority_lock_v2(); RETURN NULL; END $$;
CREATE FUNCTION public._payment_epoch_advance_v2() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.payment_authority_epoch_v2 SET epoch=epoch+1 WHERE id=1;
 RETURN NULL;
END $$;
CREATE TRIGGER payment_authority_lock_v2 BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.hitpay_settings FOR EACH STATEMENT EXECUTE FUNCTION public._payment_authority_statement_v2();
CREATE TRIGGER payment_authority_lock_v2 BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.hitpay_secret_meta FOR EACH STATEMENT EXECUTE FUNCTION public._payment_authority_statement_v2();
CREATE TRIGGER payment_authority_epoch_v2 AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.hitpay_settings FOR EACH STATEMENT EXECUTE FUNCTION public._payment_epoch_advance_v2();
CREATE TRIGGER payment_authority_epoch_v2 AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.hitpay_secret_meta FOR EACH STATEMENT EXECUTE FUNCTION public._payment_epoch_advance_v2();


CREATE OR REPLACE FUNCTION public.hitpay_config_revision_v1() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT pg_catalog.md5(pg_catalog.jsonb_build_object(
 'authority_epoch',(SELECT epoch FROM public.payment_authority_epoch_v2 WHERE id=1),
 'settings', (SELECT jsonb_build_array(s.xmin::text,s.mode,s.hitpay_enabled,s.whatsapp_enabled,s.duitnow_enabled,s.domain_rules) FROM public.hitpay_settings s WHERE id=1),
 'secrets', (SELECT coalesce(pg_catalog.jsonb_object_agg(m.slot,pg_catalog.jsonb_build_array(m.xmin::text,m.set_at)),'{}'::jsonb) FROM public.hitpay_secret_meta m)
 )::text)
$$;


-- Catalog guards: only authority-bearing fields, no ordinary stock/reserved/settlement writes.
CREATE OR REPLACE FUNCTION public.guard_paid_product_rails() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE off constant jsonb:='{"hitpay":false,"whatsapp":false,"duitnow":false}'; only_hitpay constant jsonb:='{"hitpay":true,"whatsapp":false,"duitnow":false}';
 locked boolean:=public._payment_locked_v2(NEW.product_kind::text,NEW.delivery_method::text);
 paid boolean; safe_reduction boolean:=false; old_scope jsonb; new_scope jsonb;
BEGIN
 PERFORM public._payment_authority_lock_v2();
 IF TG_OP='INSERT' THEN
   IF locked AND NEW.payment_rails=off THEN NEW.payment_rails:=only_hitpay; END IF;
   IF NOT public._payment_rail_shape_v2(NEW.payment_rails) OR (locked AND NEW.payment_rails<>only_hitpay) OR (NOT locked AND NEW.payment_rails<>off) THEN
     RAISE EXCEPTION 'PRODUCT_INITIAL_RAILS_INVALID' USING ERRCODE='22023';
   END IF;
 ELSE
   IF NEW.payment_rails IS DISTINCT FROM OLD.payment_rails OR public._payment_locked_v2(OLD.product_kind::text,OLD.delivery_method::text) IS DISTINCT FROM locked THEN
     IF NOT public._payment_rail_shape_v2(NEW.payment_rails) OR (locked AND NEW.payment_rails<>only_hitpay) THEN RAISE EXCEPTION 'PRODUCT_RAILS_INVALID' USING ERRCODE='22023'; END IF;
   END IF;
   -- Ignore unrelated descriptive/inventory fields. Keep price, currency and eligibility changes distinct.
   old_scope:=jsonb_build_array(OLD.is_active,OLD.status,OLD.catalog_visible,OLD.product_kind,OLD.delivery_method,OLD.fulfillment_type,OLD.inventory_policy,OLD.billing_model,OLD.payment_policy,OLD.requires_package,OLD.archived_at,OLD.draft_of,OLD.publish_at,OLD.preorder,OLD.early_access_until,OLD.currency);
   new_scope:=jsonb_build_array(NEW.is_active,NEW.status,NEW.catalog_visible,NEW.product_kind,NEW.delivery_method,NEW.fulfillment_type,NEW.inventory_policy,NEW.billing_model,NEW.payment_policy,NEW.requires_package,NEW.archived_at,NEW.draft_of,NEW.publish_at,NEW.preorder,NEW.early_access_until,NEW.currency);
   IF new_scope IS NOT DISTINCT FROM old_scope AND NEW.price_cents IS NOT DISTINCT FROM OLD.price_cents AND NEW.payment_rails IS NOT DISTINCT FROM OLD.payment_rails THEN RETURN NEW; END IF;
   safe_reduction:=new_scope IS NOT DISTINCT FROM old_scope
      AND (NEW.price_cents IS NOT DISTINCT FROM OLD.price_cents OR (OLD.price_cents>0 AND NEW.price_cents>=0 AND NEW.price_cents<=OLD.price_cents))
      AND (NEW.payment_rails IS NOT DISTINCT FROM OLD.payment_rails OR public._payment_rails_reduction_v2(OLD.payment_rails,NEW.payment_rails));
 END IF;
 -- An inactive product may be edited or safely unpublished even with historical malformed preferences.
 IF NEW.is_active IS DISTINCT FROM TRUE OR safe_reduction THEN RETURN NEW; END IF;
 paid:=coalesce(NEW.price_cents>0,false) OR EXISTS(SELECT 1 FROM public.product_variants v WHERE v.product_id=NEW.id AND coalesce(v.price_cents,NEW.price_cents,0)>0)
 OR EXISTS(SELECT 1 FROM public.product_packages p WHERE p.product_id=NEW.id AND p.price_cents>0);
 IF paid AND NOT public._payment_product_ready_v2(NEW.payment_rails,NEW.product_kind::text,NEW.delivery_method::text) THEN
  RAISE EXCEPTION 'PRODUCT_NEEDS_EFFECTIVE_RAIL' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.guard_paid_variant_rails() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.products%ROWTYPE; newprice integer; oldprice integer; package_paid boolean:=false;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.product_id IS NOT DISTINCT FROM OLD.product_id AND NEW.price_cents IS NOT DISTINCT FROM OLD.price_cents AND NEW.package_id IS NOT DISTINCT FROM OLD.package_id THEN RETURN NEW; END IF;
 END IF;
 PERFORM public._payment_authority_lock_v2();
 SELECT * INTO p FROM public.products WHERE id=NEW.product_id FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_NOT_FOUND' USING ERRCODE='23503'; END IF;
 IF NEW.package_id IS NOT NULL THEN
  SELECT coalesce(k.price_cents>0,false) INTO package_paid FROM public.product_packages k WHERE k.id=NEW.package_id AND k.product_id=NEW.product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_PACKAGE_NOT_OWNED' USING ERRCODE='23503'; END IF;
 END IF;
 IF p.is_active IS DISTINCT FROM TRUE THEN RETURN NEW; END IF;
 newprice:=coalesce(NEW.price_cents,p.price_cents,0);
 IF TG_OP='UPDATE' THEN
  oldprice:=coalesce(OLD.price_cents,p.price_cents,0);
  IF NEW.product_id IS NOT DISTINCT FROM OLD.product_id AND NEW.package_id IS NOT DISTINCT FROM OLD.package_id
     AND oldprice>0 AND newprice>=0 AND newprice<=oldprice THEN RETURN NEW; END IF;
 END IF;
 IF (newprice>0 OR package_paid) AND NOT public._payment_product_ready_v2(p.payment_rails,p.product_kind::text,p.delivery_method::text) THEN RAISE EXCEPTION 'PRODUCT_NEEDS_EFFECTIVE_RAIL' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.guard_paid_package_rails_v2() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.products%ROWTYPE;
BEGIN
 IF TG_OP='UPDATE' THEN IF NEW.product_id IS NOT DISTINCT FROM OLD.product_id AND NEW.price_cents IS NOT DISTINCT FROM OLD.price_cents THEN RETURN NEW; END IF; END IF;
 PERFORM public._payment_authority_lock_v2();
 IF TG_OP='UPDATE' THEN
  IF NEW.product_id IS DISTINCT FROM OLD.product_id AND EXISTS(SELECT 1 FROM public.product_variants v WHERE v.package_id=OLD.id AND v.product_id IS DISTINCT FROM NEW.product_id) THEN
    RAISE EXCEPTION 'PRODUCT_PACKAGE_REPARENT_LINKED_VARIANT' USING ERRCODE='23503';
  END IF;
 END IF;
 SELECT * INTO p FROM public.products WHERE id=NEW.product_id FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_NOT_FOUND' USING ERRCODE='23503'; END IF;
 IF p.is_active IS DISTINCT FROM TRUE THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.product_id IS NOT DISTINCT FROM OLD.product_id AND OLD.price_cents>0 AND NEW.price_cents>=0 AND NEW.price_cents<=OLD.price_cents THEN RETURN NEW; END IF;
 END IF;
 IF NEW.price_cents>0 AND NOT public._payment_product_ready_v2(p.payment_rails,p.product_kind::text,p.delivery_method::text) THEN RAISE EXCEPTION 'PRODUCT_NEEDS_EFFECTIVE_RAIL' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.guard_product_rail_authority_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.payment_rails IS NOT DISTINCT FROM OLD.payment_rails THEN RETURN NEW; END IF;
 -- No GUC or generic service_role call grants this transaction-bound capability.
 IF NOT EXISTS(SELECT 1 FROM public.payment_authority_context_v2 c WHERE c.xid=txid_current() AND c.scope='product' AND c.target=NEW.id AND c.request->'rails'=NEW.payment_rails) THEN
  RAISE EXCEPTION 'product_rail_confirmation_required' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER guard_paid_product_rails ON public.products;
CREATE TRIGGER guard_paid_product_rails BEFORE INSERT OR UPDATE OF price_cents,is_active,payment_rails,status,catalog_visible,product_kind,delivery_method,fulfillment_type,inventory_policy,billing_model,payment_policy,requires_package,archived_at,draft_of,publish_at,preorder,early_access_until,currency ON public.products FOR EACH ROW EXECUTE FUNCTION public.guard_paid_product_rails();
DROP TRIGGER guard_paid_variant_rails ON public.product_variants;
CREATE TRIGGER guard_paid_variant_rails BEFORE INSERT OR UPDATE OF product_id,price_cents,package_id ON public.product_variants FOR EACH ROW EXECUTE FUNCTION public.guard_paid_variant_rails();
CREATE TRIGGER guard_paid_package_rails_v2 BEFORE INSERT OR UPDATE OF product_id,price_cents ON public.product_packages FOR EACH ROW EXECUTE FUNCTION public.guard_paid_package_rails_v2();
CREATE TRIGGER payment_authority_lock_v2 BEFORE INSERT OR UPDATE OF price_cents,is_active,payment_rails,status,catalog_visible,product_kind,delivery_method,fulfillment_type,inventory_policy,billing_model,payment_policy,requires_package,archived_at,draft_of,publish_at,preorder,early_access_until,currency ON public.products FOR EACH STATEMENT EXECUTE FUNCTION public._payment_authority_statement_v2();
CREATE TRIGGER payment_authority_lock_v2 BEFORE INSERT OR UPDATE OF product_id,price_cents,package_id ON public.product_variants FOR EACH STATEMENT EXECUTE FUNCTION public._payment_authority_statement_v2();
CREATE TRIGGER payment_authority_lock_v2 BEFORE INSERT OR UPDATE OF product_id,price_cents ON public.product_packages FOR EACH STATEMENT EXECUTE FUNCTION public._payment_authority_statement_v2();


CREATE OR REPLACE FUNCTION public.hitpay_admin_set_secret(p_slot text, p_value text, p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_name text;
  v_id uuid;
  v_value text := btrim(coalesce(p_value, ''));
  v_last4 text;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF p_slot IS NULL OR p_slot NOT IN (
    'sandbox_api_key',
    'sandbox_salt',
    'sandbox_standby_salt',
    'live_api_key',
    'live_salt',
    'live_standby_salt'
  ) THEN
    RAISE EXCEPTION 'HITPAY_SLOT_INVALID' USING ERRCODE = '22023';
  END IF;
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'HITPAY_ACTOR_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_value) < 8 OR char_length(v_value) > 512 OR v_value ~ '\s' THEN
    RAISE EXCEPTION 'HITPAY_SECRET_INVALID' USING ERRCODE = '22023';
  END IF;

  v_name := 'hitpay_' || p_slot;
  SELECT s.id INTO v_id FROM vault.secrets s WHERE s.name = v_name;
  IF v_id IS NULL THEN
    PERFORM vault.create_secret(v_value, v_name, 'HitPay ' || p_slot || ' (entered in admin payments)');
  ELSE
    PERFORM vault.update_secret(v_id, v_value, v_name, 'HitPay ' || p_slot || ' (entered in admin payments)');
  END IF;

  v_last4 := right(v_value, 4);
  INSERT INTO public.hitpay_secret_meta (slot, last4, set_at, set_by)
  VALUES (p_slot, v_last4, now(), p_actor)
  ON CONFLICT (slot) DO UPDATE SET last4 = EXCLUDED.last4, set_at = EXCLUDED.set_at, set_by = EXCLUDED.set_by;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor,
    'payment.hitpay_secrets_updated',
    'hitpay_secret',
    p_slot,
    jsonb_build_object('slot', p_slot, 'last4', v_last4)
  );

  -- Refresh public_payment_methods.hitpay_ready when live Vault slots change.
  UPDATE public.hitpay_settings SET updated_at = now() WHERE id = 1;

  RETURN jsonb_build_object('slot', p_slot, 'last4', v_last4);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_whatsapp_duitnow(
  p_actor uuid,
  p_whatsapp_number text,
  p_duitnow_account_name text,
  p_duitnow_account_number text,
  p_duitnow_qr_image_url text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_current_qr text;
  v_current_verified_at timestamptz;
  v_current_account_name text;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_whatsapp_number IS NOT NULL AND p_whatsapp_number !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'WHATSAPP_NUMBER_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT duitnow_qr_image_url, duitnow_qr_verified_at, duitnow_account_name
    INTO v_current_qr, v_current_verified_at, v_current_account_name
  FROM public.hitpay_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING';
  END IF;
  IF p_duitnow_qr_image_url IS DISTINCT FROM v_current_qr THEN
    RAISE EXCEPTION 'DUITNOW_QR_USE_VERIFIED_STUDIO' USING ERRCODE = '22023';
  END IF;
  IF v_current_verified_at IS NOT NULL AND (
       NULLIF(btrim(p_duitnow_account_name), '') IS DISTINCT FROM NULLIF(btrim(v_current_account_name), '')
       OR NOT EXISTS (
         SELECT 1 FROM public.store_duitnow_qr_history q
         WHERE q.activated_at IS NOT NULL AND q.deactivated_at IS NULL
           AND NULLIF(btrim(q.account_name), '') IS NOT NULL
           AND NULLIF(btrim(q.account_name), '') IS NOT DISTINCT FROM NULLIF(btrim(v_current_account_name), '')
       )
     ) THEN
    RAISE EXCEPTION 'DUITNOW_QR_USE_VERIFIED_STUDIO' USING ERRCODE = '22023';
  END IF;

  UPDATE public.hitpay_settings
  SET whatsapp_number = NULLIF(btrim(p_whatsapp_number), ''),
      duitnow_account_name = NULLIF(btrim(p_duitnow_account_name), ''),
      duitnow_account_number = NULLIF(btrim(p_duitnow_account_number), ''),
      updated_at = now(), updated_by = p_actor
  WHERE id = 1;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.whatsapp_duitnow_updated', 'hitpay_settings', '1',
          jsonb_build_object('updated', true));
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- R91 revision-bound manual destination updates. Never let a stale second tab
-- overwrite a newer saved phone, payee, or verified QR association.
CREATE FUNCTION public.admin_update_whatsapp_duitnow_v2(
  p_actor uuid, p_revision text, p_whatsapp_number text,
  p_duitnow_account_name text, p_duitnow_account_number text, p_duitnow_qr_image_url text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='3s' AS $$
BEGIN
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_revision IS NULL OR p_revision !~ '^[a-f0-9]{32}$' THEN
    RAISE EXCEPTION 'PAYMENT_CONFIG_REVISION_INVALID' USING ERRCODE='22023';
  END IF;
  PERFORM public._payment_authority_lock_v2();
  PERFORM 1 FROM public.hitpay_settings WHERE id=1 FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING'; END IF;
  IF public.admin_payment_configuration_authority_v2()->>'control_plane_version' IS DISTINCT FROM 'vault-control-v1'
    OR public.admin_payment_configuration_authority_v2()->'accepting_new_payments' IS DISTINCT FROM 'false'::jsonb THEN
    RAISE EXCEPTION 'PAYMENT_CONTROL_UNAVAILABLE' USING ERRCODE='42501';
  END IF;
  IF public.hitpay_config_revision_v1() IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'PAYMENT_CONFIG_STALE' USING ERRCODE='40001';
  END IF;
  RETURN public.admin_update_whatsapp_duitnow(
    p_actor, p_whatsapp_number, p_duitnow_account_name,
    p_duitnow_account_number, p_duitnow_qr_image_url
  );
END $$;
REVOKE ALL ON FUNCTION public.admin_update_whatsapp_duitnow_v2(uuid,text,text,text,text,text)
  FROM PUBLIC,anon,authenticated,service_role,authenticator,sandbox_exec;
GRANT EXECUTE ON FUNCTION public.admin_update_whatsapp_duitnow_v2(uuid,text,text,text,text,text) TO service_role;
-- The old unversioned RPC remains an internal helper, never a public writer.
REVOKE ALL ON FUNCTION public.admin_update_whatsapp_duitnow(uuid,text,text,text,text)
  FROM PUBLIC,anon,authenticated,service_role,authenticator,sandbox_exec;

CREATE OR REPLACE FUNCTION public.admin_activate_store_duitnow_qr(
  p_actor uuid,
  p_url text,
  p_file_path text,
  p_merchant_name text,
  p_account_name text,
  p_verify_result jsonb,
  p_history_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_now timestamptz := now();
  v_history_id uuid;
  v_account_name text;
  v_verified_hash text;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(btrim(p_url), '') IS NULL OR NULLIF(btrim(p_file_path), '') IS NULL
     OR p_verify_result IS NULL OR COALESCE(p_verify_result->>'emv_sha256', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'DUITNOW_QR_INVALID' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.hitpay_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING'; END IF;

  IF p_history_id IS NOT NULL THEN
    SELECT account_name, verify_result->>'emv_sha256' INTO v_account_name, v_verified_hash
    FROM public.store_duitnow_qr_history
    WHERE id = p_history_id AND image_path = p_file_path FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'DUITNOW_QR_HISTORY_MISSING'; END IF;
    IF NULLIF(btrim(v_account_name), '') IS NULL THEN RAISE EXCEPTION 'DUITNOW_QR_ACCOUNT_IDENTITY_MISSING'; END IF;
    IF p_account_name IS DISTINCT FROM v_account_name THEN RAISE EXCEPTION 'DUITNOW_QR_ACCOUNT_IDENTITY_MISMATCH'; END IF;
    IF v_verified_hash IS DISTINCT FROM p_verify_result->>'emv_sha256' THEN
      RAISE EXCEPTION 'DUITNOW_QR_HISTORY_CHANGED';
    END IF;
  ELSE
    v_account_name := NULLIF(btrim(p_account_name), '');
    IF v_account_name IS NULL THEN RAISE EXCEPTION 'DUITNOW_QR_ACCOUNT_IDENTITY_MISSING'; END IF;
  END IF;

  UPDATE public.store_duitnow_qr_history SET deactivated_at = v_now
    WHERE activated_at IS NOT NULL AND deactivated_at IS NULL;
  IF p_history_id IS NULL THEN
    INSERT INTO public.store_duitnow_qr_history
      (image_path, merchant_name, account_name, verify_result, uploaded_by, activated_at)
    VALUES (p_file_path, p_merchant_name, v_account_name, p_verify_result, p_actor, v_now)
    RETURNING id INTO v_history_id;
  ELSE
    UPDATE public.store_duitnow_qr_history
    SET merchant_name = p_merchant_name, verify_result = p_verify_result,
        activated_at = v_now, deactivated_at = NULL
    WHERE id = p_history_id
    RETURNING id INTO v_history_id;
  END IF;

  UPDATE public.hitpay_settings
  SET duitnow_qr_image_url = p_url,
      duitnow_account_name = v_account_name,
      duitnow_qr_verified_at = v_now, duitnow_qr_merchant_name = p_merchant_name,
      updated_at = v_now, updated_by = p_actor
  WHERE id = 1;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, CASE WHEN p_history_id IS NULL THEN 'payment.duitnow_qr_uploaded'
                        ELSE 'payment.duitnow_qr_restored' END,
          'hitpay_settings', v_history_id::text,
          jsonb_build_object('history_id', v_history_id, 'file_path', p_file_path, 'merchant_name', p_merchant_name));
  INSERT INTO public.store_audit_log (actor, action, entity, after)
  VALUES (p_actor, CASE WHEN p_history_id IS NULL THEN 'payment.duitnow_qr_uploaded'
                        ELSE 'payment.duitnow_qr_restored' END,
          'hitpay_settings', jsonb_build_object('history_id', v_history_id, 'verified_at', v_now));
  RETURN jsonb_build_object('ok', true, 'history_id', v_history_id, 'verified_at', v_now);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_remove_store_duitnow_qr(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.hitpay_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING'; END IF;

  UPDATE public.store_duitnow_qr_history SET deactivated_at = v_now
    WHERE activated_at IS NOT NULL AND deactivated_at IS NULL;
  UPDATE public.hitpay_settings
  SET duitnow_qr_image_url = NULL, duitnow_qr_verified_at = NULL,
      duitnow_qr_merchant_name = NULL, updated_at = v_now, updated_by = p_actor
  WHERE id = 1;
  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.duitnow_qr_removed', 'hitpay_settings', '1', jsonb_build_object('removed_at', v_now));
  INSERT INTO public.store_audit_log (actor, action, entity, after)
  VALUES (p_actor, 'payment.duitnow_qr_removed', 'hitpay_settings', jsonb_build_object('removed_at', v_now));
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.hitpay_admin_set_mode(p_mode text, p_actor uuid, p_live_check text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_previous text;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF p_mode IS NULL OR p_mode NOT IN ('sandbox', 'live') THEN
    RAISE EXCEPTION 'HITPAY_MODE_INVALID' USING ERRCODE = '22023';
  END IF;
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'HITPAY_ACTOR_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF p_mode = 'live' THEN
    RAISE EXCEPTION 'PAYMENT_LIVE_ACTIVATION_NOT_IN_SCOPE' USING ERRCODE='42501';
    IF p_live_check IS DISTINCT FROM 'ok' THEN
      RAISE EXCEPTION 'HITPAY_LIVE_CHECK_REQUIRED' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_api_key')
      OR NOT EXISTS (SELECT 1 FROM public.hitpay_secret_meta m WHERE m.slot = 'live_salt')
      OR NOT EXISTS (SELECT 1 FROM vault.secrets s WHERE s.name = 'hitpay_live_api_key')
      OR NOT EXISTS (SELECT 1 FROM vault.secrets s WHERE s.name = 'hitpay_live_salt') THEN
      RAISE EXCEPTION 'HITPAY_LIVE_KEYS_MISSING' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT s.mode INTO v_previous FROM public.hitpay_settings s WHERE s.id = 1;

  INSERT INTO public.hitpay_settings (id, mode, updated_at, updated_by)
  VALUES (1, p_mode, now(), p_actor)
  ON CONFLICT (id) DO UPDATE SET mode = EXCLUDED.mode, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor,
    'hitpay.mode_changed',
    'hitpay_settings',
    '1',
    jsonb_build_object(
      'from', coalesce(v_previous, 'unset'),
      'to', p_mode,
      'live_check', CASE WHEN p_mode = 'live' THEN 'ok' ELSE 'not_required' END
    )
  );

  RETURN jsonb_build_object('mode', p_mode, 'previous', coalesce(v_previous, 'unset'));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_payment_rail(
  p_actor uuid, p_rail text, p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_rail IS NULL OR p_rail NOT IN ('hitpay', 'whatsapp', 'duitnow') THEN
    RAISE EXCEPTION 'PAYMENT_RAIL_INVALID' USING ERRCODE = '22023';
  END IF;

  UPDATE public.hitpay_settings
  SET
    hitpay_enabled = CASE WHEN p_rail = 'hitpay' THEN p_enabled ELSE hitpay_enabled END,
    whatsapp_enabled = CASE WHEN p_rail = 'whatsapp' THEN p_enabled ELSE whatsapp_enabled END,
    duitnow_enabled = CASE WHEN p_rail = 'duitnow' THEN p_enabled ELSE duitnow_enabled END,
    updated_at = now(),
    updated_by = p_actor
  WHERE id = 1;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.rail_mode_toggled', 'hitpay_settings', p_rail,
          jsonb_build_object('rail', p_rail, 'enabled', p_enabled));

  RETURN jsonb_build_object('rail', p_rail, 'enabled', p_enabled);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_domain_rule(
  p_actor uuid,
  p_domain text,
  p_rail text,
  p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_settings_id integer;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_domain IS NULL OR p_domain NOT IN ('store', 'memberships', 'boosts', 'flex_league', 'team_league') THEN
    RAISE EXCEPTION 'PAYMENT_DOMAIN_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_rail IS NULL OR p_rail NOT IN ('hitpay', 'whatsapp', 'duitnow') THEN
    RAISE EXCEPTION 'PAYMENT_RAIL_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'PAYMENT_DOMAIN_RULE_ENABLED_INVALID' USING ERRCODE = '22023';
  END IF;
  IF p_domain IN ('memberships', 'boosts') AND p_rail <> 'hitpay' AND p_enabled THEN
    RAISE EXCEPTION 'rail_not_allowed_for_domain'
      USING ERRCODE = 'P0001', HINT = 'HitPay only (owner rule A2)';
  END IF;
  IF p_domain IN ('memberships', 'boosts') AND p_rail = 'hitpay' AND NOT p_enabled THEN
    RAISE EXCEPTION 'rail_not_allowed_for_domain'
      USING ERRCODE = 'P0001', HINT = 'HitPay cannot be disabled on HitPay-only domains (owner rule A2)';
  END IF;

  IF EXISTS (SELECT 1 FROM public.hitpay_settings WHERE id=1 AND jsonb_typeof(domain_rules) IS DISTINCT FROM 'object') THEN
    RAISE EXCEPTION 'PAYMENT_DOMAIN_RECONCILIATION_REQUIRED';
  END IF;

  UPDATE public.hitpay_settings
  SET domain_rules = jsonb_set(
        coalesce(domain_rules, '{}'::jsonb),
        ARRAY[p_domain],
        CASE WHEN p_domain IN ('memberships','boosts') THEN jsonb_build_object('hitpay',true,'whatsapp',false,'duitnow',false) ELSE jsonb_build_object('hitpay',(domain_rules->p_domain->'hitpay'='true'::jsonb) IS TRUE,'whatsapp',(domain_rules->p_domain->'whatsapp'='true'::jsonb) IS TRUE,'duitnow',(domain_rules->p_domain->'duitnow'='true'::jsonb) IS TRUE) END
          || jsonb_build_object(p_rail, p_enabled),
        true
      ),
      updated_at = now(),
      updated_by = p_actor
  WHERE id = 1
  RETURNING id INTO v_settings_id;

  IF v_settings_id IS NULL THEN
    RAISE EXCEPTION 'PAYMENT_SETTINGS_MISSING' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor,
    'payment.domain_rule_updated',
    'hitpay_settings',
    p_domain || ':' || p_rail,
    jsonb_build_object('domain', p_domain, 'rail', p_rail, 'enabled', p_enabled)
  );

  RETURN jsonb_build_object('domain', p_domain, 'rail', p_rail, 'enabled', p_enabled);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_product_payment_rails_atomic(
  p_actor uuid,
  p_product_id uuid,
  p_rails jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_kind text;
  v_price integer;
  v_active boolean;
  v_previous_operation text;
  v_audit_key text := 'product-rails:' || gen_random_uuid()::text;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF public._payment_staff_v2(p_actor) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'product_rails_read_committed_required' USING ERRCODE = '25000';
  END IF;
  IF p_rails IS NULL OR jsonb_typeof(p_rails) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_rails->'hitpay') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_rails->'whatsapp') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_rails->'duitnow') IS DISTINCT FROM 'boolean'
     OR p_rails - 'hitpay' - 'whatsapp' - 'duitnow' <> '{}'::jsonb THEN
    RAISE EXCEPTION 'PRODUCT_RAILS_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT p.product_kind, p.price_cents, p.is_active INTO v_kind, v_price, v_active
  FROM public.products p WHERE p.id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'product_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_kind = 'power_up' AND p_rails <> '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb THEN
    RAISE EXCEPTION 'rail_not_allowed_for_domain' USING ERRCODE = '22023';
  END IF;
  -- R43: common transition guard enforces effective methods, including safe emergency rail removal.

  v_previous_operation := current_setting('ilwir.store_mutation', true);
  PERFORM set_config('ilwir.store_mutation', jsonb_build_object(
    'product_id', p_product_id, 'actor', p_actor,
    'action', 'store.product_payment_rails_updated', 'idempotency_key', v_audit_key
  )::text, true);
  UPDATE public.products SET payment_rails = p_rails WHERE id = p_product_id;
  PERFORM set_config('ilwir.store_mutation', coalesce(v_previous_operation, ''), true);

  -- A missing or altered trigger cannot turn an unaudited update into success.
  IF NOT EXISTS (SELECT 1 FROM public.store_audit_log a
    WHERE a.idempotency_key = v_audit_key AND a.actor = p_actor
      AND a.action = 'store.product_payment_rails_updated' AND a.entity_id = p_product_id) THEN
    RAISE EXCEPTION 'product_rails_audit_missing';
  END IF;
  RETURN jsonb_build_object('ok', true, 'product_id', p_product_id, 'audit_id', (SELECT id FROM public.store_audit_log WHERE idempotency_key=v_audit_key));
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_product_atomic(_product_id uuid, _actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET lock_timeout = '3s'
AS $$
DECLARE
  _row public.products;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF public._payment_staff_v2(_actor) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE='42501'; END IF;
  UPDATE public.products
     SET is_active = true,
         status = 'published',
         catalog_visible = true
   WHERE id = _product_id
  RETURNING * INTO _row;

  IF _row.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('product_not_found'));
  END IF;

  INSERT INTO public.store_audit_log (actor, action, entity, entity_id, after)
  VALUES (_actor, 'product.publish', 'products', _product_id,
          jsonb_build_object('is_active', true, 'status', 'published', 'catalog_visible', true));

  RETURN jsonb_build_object('ok', true, 'product_id', _product_id);
END $$;

CREATE OR REPLACE FUNCTION public.confirm_store_product_mutation(
  p_product_id uuid, p_actor uuid, p_tool text, p_before jsonb, p_patch jsonb, p_key text
) returns jsonb language plpgsql security definer set search_path = public SET lock_timeout = '3s'
AS $$
declare
  current_row public.products%rowtype;
  audit_row public.store_audit_log%rowtype;
  assignments text;
  field_name text;
  old_operation text;
  original_patch jsonb := p_patch;
begin
  PERFORM public._payment_authority_lock_v2();
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_tool is null or p_tool not in ('store_update_product_draft','store_update_live_product','store_manage_product_media','store_set_product_active') then
    raise exception 'unknown_tool' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256 or jsonb_typeof(p_patch) is distinct from 'object' or jsonb_typeof(p_before) is distinct from 'object' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;
  -- Per-key lock serializes retries, even when they race on different requests.
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.' || p_tool
       or audit_row.entity is distinct from 'products'
       or audit_row.before is distinct from p_before
       or audit_row.omni_product_request is distinct from original_patch then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('changed',false,'audit_id',audit_row.id);
  end if;
  select * into current_row from public.products where id = p_product_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if to_jsonb(current_row) is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;
  for field_name in select jsonb_object_keys(p_patch) loop
    if field_name in ('id','created_at','updated_at','version_id','draft_of')
       or (field_name in ('is_active','status','catalog_visible','archived_at') and p_tool <> 'store_set_product_active')
       or not exists(select 1 from pg_attribute where attrelid='public.products'::regclass and attname=field_name and attnum>0 and not attisdropped) then
      raise exception 'protected_field' using errcode = '22023';
    end if;
    if (to_jsonb(current_row)->field_name) is not distinct from (p_patch->field_name) then
      p_patch := p_patch - field_name;
    end if;
  end loop;
  if p_patch = '{}'::jsonb then
    insert into public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key,omni_product_request)
    values(p_actor,'mcp.'||p_tool,'products',p_product_id,p_before,p_before,p_key,original_patch) returning * into audit_row;
    return jsonb_build_object('changed',false,'audit_id',audit_row.id);
  end if;
  if p_patch ? 'product_kind' and exists(select 1 from public.order_items oi join public.product_variants v on v.id=oi.variant_id where v.product_id=p_product_id) then
    raise exception 'kind_locked' using errcode = '22023';
  end if;
  select string_agg(format('%I = incoming.%I', key, key), ', ' order by key)
    into assignments from jsonb_object_keys(p_patch) key;
  old_operation := current_setting('ilwir.store_mutation', true);
  perform set_config('ilwir.store_mutation', jsonb_build_object('product_id',p_product_id,'actor',p_actor,
    'action','mcp.' || p_tool,'idempotency_key',p_key)::text, true);
  execute format('update public.products p set %s from jsonb_populate_record(null::public.products, $1) incoming where p.id=$2', assignments)
    using p_patch, p_product_id;
  perform set_config('ilwir.store_mutation', coalesce(old_operation,''), true);
  select * into audit_row from public.store_audit_log where idempotency_key=p_key;
  if not found then raise exception 'audit_missing'; end if;
  update public.store_audit_log set omni_product_request=original_patch where id=audit_row.id;
  return jsonb_build_object('changed',true,'audit_id',audit_row.id);
end $$;

CREATE OR REPLACE FUNCTION public.confirm_store_variant_set(
  p_product_id uuid,
  p_actor uuid,
  p_tool text,
  p_before jsonb,
  p_variants jsonb,
  p_clear boolean,
  p_key text
) returns jsonb
language plpgsql
security definer
set search_path = public
SET lock_timeout = '3s'
AS $$
declare
  audit_row public.store_audit_log%rowtype;
  current_snapshot jsonb;
  after_snapshot jsonb;
  item jsonb;
  item_id uuid;
  allowed_keys text[] := array['id', 'sku', 'size', 'color', 'stock', 'price_cents', 'package_id'];
  key_name text;
  keep_ids uuid[] := '{}';
  dropped_ids uuid[];
  new_audit_id uuid;
begin
  PERFORM public._payment_authority_lock_v2();
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_tool <> 'store_set_variants' then
    raise exception 'unknown_tool' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256
     or jsonb_typeof(p_variants) <> 'array' or jsonb_typeof(p_before) <> 'array' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.' || p_tool then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('changed', false, 'audit_id', audit_row.id);
  end if;

  perform 1 from public.products where id = p_product_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]'::jsonb) into current_snapshot
  from public.product_variants v where v.product_id = p_product_id;
  if current_snapshot is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;

  -- An empty list replaces the whole set with nothing, which must be an explicit choice.
  if jsonb_array_length(p_variants) = 0 and not coalesce(p_clear, false) then
    raise exception 'empty_requires_clear' using errcode = '22023';
  end if;

  -- Validate every incoming item before the first write.
  for item in select value from jsonb_array_elements(p_variants) loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'invalid_variant' using errcode = '22023';
    end if;
    for key_name in select jsonb_object_keys(item) loop
      if not (key_name = any(allowed_keys)) then
        raise exception 'unknown_field' using errcode = '22023';
      end if;
    end loop;
    if item ? 'id' then
      item_id := (item->>'id')::uuid;
      if not exists (select 1 from public.product_variants where id = item_id and product_id = p_product_id) then
        raise exception 'not_owned' using errcode = '42501';
      end if;
      keep_ids := keep_ids || item_id;
    end if;
  end loop;

  -- Refuse to drop any variant that has order history, across the whole product, before writing anything.
  select coalesce(array_agg(v.id), '{}') into dropped_ids
  from public.product_variants v
  where v.product_id = p_product_id and not (v.id = any(keep_ids));
  if exists (select 1 from public.order_items oi where oi.variant_id = any(dropped_ids)) then
    raise exception 'variant_has_orders' using errcode = '22023';
  end if;

  -- Owned fields are replaced as a set. A duplicate SKU raises a unique violation, which rolls back the call.
  for item in select value from jsonb_array_elements(p_variants) loop
    if item ? 'id' then
      update public.product_variants v set
        sku = nullif(btrim(item->>'sku'), ''),
        size = nullif(item->>'size', ''),
        color = nullif(item->>'color', ''),
        stock = (item->>'stock')::integer,
        price_cents = (item->>'price_cents')::integer,
        package_id = nullif(item->>'package_id', '')::uuid
      where v.id = (item->>'id')::uuid and v.product_id = p_product_id;
    else
      insert into public.product_variants(product_id, sku, size, color, stock, price_cents, package_id)
      values (p_product_id, nullif(btrim(item->>'sku'), ''), nullif(item->>'size', ''), nullif(item->>'color', ''),
        (item->>'stock')::integer, (item->>'price_cents')::integer, nullif(item->>'package_id', '')::uuid);
    end if;
  end loop;

  -- A concurrent order that lands after the check is caught by the FK (order_items.variant_id ON DELETE RESTRICT).
  begin
    delete from public.product_variants where id = any(dropped_ids);
  exception when foreign_key_violation then
    raise exception 'variant_has_orders' using errcode = '22023';
  end;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]'::jsonb) into after_snapshot
  from public.product_variants v where v.product_id = p_product_id;
  if after_snapshot = current_snapshot then
    return jsonb_build_object('changed', false, 'audit_id', null);
  end if;

  insert into public.store_audit_log(actor, action, entity, entity_id, before, after, idempotency_key)
  values (p_actor, 'mcp.' || p_tool, 'product_variants', p_product_id, current_snapshot, after_snapshot, p_key)
  returning id into new_audit_id;

  return jsonb_build_object('changed', true, 'audit_id', new_audit_id,
    'variant_count', jsonb_array_length(after_snapshot));
end
$$;

CREATE OR REPLACE FUNCTION public.confirm_store_variant_packages(
  p_product_id uuid,
  p_actor uuid,
  p_action text,
  p_before jsonb,
  p_change jsonb,
  p_key text
) returns jsonb
language plpgsql
security definer
set search_path = public
SET lock_timeout = '3s'
AS $$
declare
  audit_row public.store_audit_log%rowtype;
  prod public.products%rowtype;
  current_snapshot jsonb;
  target_ids uuid[];
  target_package uuid;
  owned_count integer;
begin
  PERFORM public._payment_authority_lock_v2();
  if p_actor is null or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_action not in ('link', 'unlink') then
    raise exception 'unknown_action' using errcode = '22023';
  end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 256
     or jsonb_typeof(p_change) <> 'object' or jsonb_typeof(p_before) <> 'array' then
    raise exception 'invalid_mutation' using errcode = '22023';
  end if;
  -- Per-key lock serializes retries, even when they race on different requests.
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  select * into audit_row from public.store_audit_log where idempotency_key = p_key;
  if found then
    if audit_row.actor is distinct from p_actor or audit_row.entity_id is distinct from p_product_id
       or audit_row.action is distinct from 'mcp.store_manage_product_packages.' || p_action then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('changed', false, 'audit_id', audit_row.id);
  end if;

  select * into prod from public.products where id = p_product_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  current_snapshot := public.product_variant_package_snapshot(p_product_id);
  if current_snapshot is distinct from p_before then
    raise exception 'stale_preview' using errcode = '40001';
  end if;

  if jsonb_typeof(p_change->'variant_ids') <> 'array' or jsonb_array_length(p_change->'variant_ids') = 0 then
    raise exception 'no_variants' using errcode = '22023';
  end if;
  select array_agg(x::uuid) into target_ids from jsonb_array_elements_text(p_change->'variant_ids') x;
  -- Every named variant must belong to this product (a foreign id is refused, not skipped).
  select count(*) into owned_count from public.product_variants v
   where v.id = any(target_ids) and v.product_id = p_product_id;
  if owned_count <> array_length(target_ids, 1) then
    raise exception 'not_owned' using errcode = '22023';
  end if;

  if p_action = 'link' then
    target_package := (p_change->>'package_id')::uuid;
    if not exists (select 1 from public.product_packages k where k.id = target_package and k.product_id = p_product_id) then
      raise exception 'not_owned' using errcode = '22023';
    end if;
    update public.product_variants set package_id = target_package
     where id = any(target_ids) and product_id = p_product_id;
  else
    -- A product that requires a package keeps one on every variant, so unlink is refused there.
    if prod.requires_package then
      raise exception 'requires_package' using errcode = '22023';
    end if;
    update public.product_variants set package_id = null
     where id = any(target_ids) and product_id = p_product_id;
  end if;

  -- The single audit row for this change, in the same transaction. A failed insert rolls the change back.
  insert into public.store_audit_log(actor, action, entity, entity_id, before, after, idempotency_key)
  values (
    p_actor,
    'mcp.store_manage_product_packages.' || p_action,
    'products',
    p_product_id,
    p_before,
    jsonb_build_object('via', 'mcp', 'change', p_change),
    p_key
  )
  returning * into audit_row;
  return jsonb_build_object('changed', true, 'audit_id', audit_row.id);
end $$;

CREATE OR REPLACE FUNCTION public.mcp_confirm_merch_kit_prices(
  p_actor uuid,
  p_product uuid,
  p_expected jsonb,
  p_prices jsonb,
  p_key text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_product record;
  v_package record;
  v_variant record;
  v_count integer := 0;
  v_variants integer := 0;
  v_expected_variants integer;
  v_audit uuid;
  v_prev record;
  v_codes text[] := ARRAY['signal-jersey', 'match-kit', 'complete-player-system'];
  v_code text;
  v_price integer;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF p_actor IS NULL OR NOT (
    public.has_role(p_actor, 'admin'::public.app_role) OR
    public.has_role(p_actor, 'super_admin'::public.app_role) OR
    public.has_role(p_actor, 'store_manager'::public.app_role)
  ) THEN RAISE EXCEPTION 'MERCHANT_STAFF_REQUIRED' USING ERRCODE = '42501'; END IF;
  IF p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$'
     OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_prices) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_expected->'packages') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_expected->'variants') IS DISTINCT FROM 'object'
  THEN RAISE EXCEPTION 'MERCHANT_INVALID_PAYLOAD' USING ERRCODE = '22023'; END IF;
  IF (SELECT COUNT(*) FROM jsonb_object_keys(p_prices)) <> 3 THEN
    RAISE EXCEPTION 'MERCHANT_EXACTLY_THREE_PRICES_REQUIRED' USING ERRCODE = '22023';
  END IF;
  FOREACH v_code IN ARRAY v_codes LOOP
    IF NOT p_prices ? v_code OR COALESCE(p_prices->>v_code, '') !~ '^[0-9]{1,7}$' THEN
      RAISE EXCEPTION 'MERCHANT_PRICE_MISSING' USING ERRCODE = '22023';
    END IF;
    v_price := (p_prices->>v_code)::integer;
    IF v_price < 100 OR v_price > 10000000 THEN
      RAISE EXCEPTION 'MERCHANT_PRICE_OUT_OF_RANGE' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  SELECT id, actor, entity_id, action INTO v_prev
    FROM public.store_audit_log WHERE idempotency_key = p_key;
  IF FOUND THEN
    IF v_prev.actor = p_actor AND v_prev.entity_id = p_product
       AND v_prev.action = 'mcp.store_manage_kit_prices' THEN
      RETURN jsonb_build_object('changed',false,'already_applied',true,'audit_id',v_prev.id);
    END IF;
    RAISE EXCEPTION 'MERCHANT_IDEMPOTENCY_CONFLICT';
  END IF;

  SELECT id, price_cents, is_active, status INTO v_product
    FROM public.products WHERE id = p_product FOR UPDATE;
  IF NOT FOUND OR v_product.is_active IS DISTINCT FROM true OR
     v_product.status::text <> 'published' THEN
    RAISE EXCEPTION 'MERCHANT_LIVE_PRODUCT_REQUIRED';
  END IF;
  IF COALESCE(p_expected->>'product_price', '') !~ '^[0-9]+$'
     OR v_product.price_cents IS DISTINCT FROM (p_expected->>'product_price')::integer THEN
    RAISE EXCEPTION 'MERCHANT_STALE_PRODUCT_PRICE';
  END IF;

  FOR v_package IN SELECT id, code, price_cents
      FROM public.product_packages WHERE product_id = p_product ORDER BY code FOR UPDATE
  LOOP
    IF NOT v_package.code = ANY(v_codes) OR
       COALESCE(p_expected->'packages'->>v_package.code, '') !~ '^[0-9]+$' OR
       v_package.price_cents IS DISTINCT FROM (p_expected->'packages'->>v_package.code)::integer
    THEN RAISE EXCEPTION 'MERCHANT_STALE_PACKAGE_PRICE'; END IF;
    v_count := v_count + 1;
  END LOOP;
  IF v_count <> 3 OR (SELECT COUNT(*) FROM jsonb_object_keys(p_expected->'packages')) <> 3 THEN
    RAISE EXCEPTION 'MERCHANT_PACKAGE_SHAPE_CHANGED';
  END IF;

  FOR v_variant IN
    SELECT v.id, v.price_cents, pp.code FROM public.product_variants v
    LEFT JOIN public.product_packages pp ON pp.id = v.package_id
    WHERE v.product_id = p_product ORDER BY v.id FOR UPDATE OF v
  LOOP
    IF v_variant.code IS NULL OR NOT v_variant.code = ANY(v_codes)
       OR COALESCE(p_expected->'variants'->>v_variant.id::text, '') !~ '^[0-9]+$'
       OR v_variant.price_cents IS DISTINCT FROM (p_expected->'variants'->>v_variant.id::text)::integer
    THEN RAISE EXCEPTION 'MERCHANT_STALE_VARIANT_PRICE'; END IF;
    v_variants := v_variants + 1;
  END LOOP;
  SELECT COUNT(*) INTO v_expected_variants FROM jsonb_object_keys(p_expected->'variants');
  IF v_variants <> v_expected_variants OR v_variants < 3 THEN
    RAISE EXCEPTION 'MERCHANT_VARIANT_SHAPE_CHANGED';
  END IF;

  -- All validation and row locks are complete. These updates and the audit share one transaction.
  UPDATE public.product_packages pp
    SET price_cents = (p_prices->>pp.code)::integer
    WHERE pp.product_id = p_product;
  UPDATE public.product_variants v
    SET price_cents = (p_prices->>pp.code)::integer
    FROM public.product_packages pp
    WHERE v.product_id = p_product AND v.package_id = pp.id;
  UPDATE public.products
    SET price_cents = (p_prices->>'signal-jersey')::integer, updated_at = now()
    WHERE id = p_product;

  INSERT INTO public.store_audit_log(actor,action,entity,entity_id,before,after,idempotency_key)
  VALUES (p_actor,'mcp.store_manage_kit_prices','products',p_product,p_expected,
    jsonb_build_object('prices',p_prices,'updated_variants',v_variants),p_key)
  RETURNING id INTO v_audit;

  RETURN jsonb_build_object('changed',true,'product_id',p_product,
     'updated_variants',v_variants,'new_base_price_cents',(p_prices->>'signal-jersey')::integer,
     'audit_id',v_audit);
END $$;

CREATE OR REPLACE FUNCTION public.rollback_store_version(_version_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '2s'
SET statement_timeout TO '15s'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _prev uuid;
  _snap jsonb;
  _prod_ids uuid[];
  _existing_product_count integer;
BEGIN
  PERFORM public._payment_authority_lock_v2();
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF public.is_staff(_uid) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  -- Lock deployment pointer before reading its predecessor, preventing a
  -- concurrent publish/rollback from making the audit before-state stale.
  BEGIN
    SELECT active_version_id INTO STRICT _prev
    FROM public.store_deployment WHERE id=true FOR UPDATE NOWAIT;
  EXCEPTION WHEN no_data_found THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_DEPLOYMENT_MISSING';
  WHEN lock_not_available THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_DEPLOYMENT_BUSY_RETRY';
  END;
  SELECT snapshot INTO _snap FROM public.store_versions WHERE id = _version_id;
  IF _snap IS NULL THEN RAISE EXCEPTION 'Version snapshot missing'; END IF;
  IF jsonb_typeof(_snap) IS DISTINCT FROM 'object'
     OR jsonb_typeof(_snap->'products') IS DISTINCT FROM 'array'
     OR jsonb_typeof(_snap->'variants') IS DISTINCT FROM 'array'
     OR jsonb_typeof(_snap->'images') IS DISTINCT FROM 'array'
     OR jsonb_typeof(_snap->'collections') IS DISTINCT FROM 'array'
     OR jsonb_typeof(_snap->'sections') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_INCOMPLETE_SNAPSHOT';
  END IF;

  SELECT COALESCE(array_agg((e->>'id')::uuid), ARRAY[]::uuid[])
    INTO _prod_ids
    FROM jsonb_array_elements(COALESCE(_snap->'products','[]'::jsonb)) e;
  IF COALESCE(array_length(_prod_ids,1),0) = 0 THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_EMPTY_PRODUCT_SNAPSHOT';
  END IF;

  -- Lock ONLY the snapshot's live parent product rows. The enforced FK from
  -- product_variants.product_id takes KEY SHARE on parent on new SKU INSERT;
  -- parent FOR UPDATE blocks that phantom until this transaction commits.
  -- Locking target variant rows below handles concurrent stock UPDATE.
  -- Both are NOWAIT so customer checkout is never forced behind an editor.
  BEGIN
    PERFORM p.id FROM public.products p
    WHERE p.id=ANY(_prod_ids) FOR UPDATE NOWAIT;
    GET DIAGNOSTICS _existing_product_count = ROW_COUNT;
    IF _existing_product_count<>cardinality(_prod_ids) THEN
      RAISE EXCEPTION 'CATALOG_ROLLBACK_PRODUCT_SET_CHANGED';
    END IF;
    PERFORM v.id FROM public.product_variants v
    WHERE v.product_id=ANY(_prod_ids) FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_STOCK_BUSY_RETRY';
  END;

  -- Historical versions can predate required product columns (e.g.
  -- product_kind, payment_rails). INSERT .. ON CONFLICT constructs a full
  -- composite with NULL for absent historical JSON keys and fails NOT NULL
  -- constraints even when the id already exists. The live product identity
  -- check above guarantees UPDATE-only is sufficient; never recreate a
  -- deleted product or overwrite newer billing, kind or payment policy.
  UPDATE public.products p SET
    slug = historical.slug,
    title = historical.title,
    description = historical.description,
    price_cents = historical.price_cents,
    currency = historical.currency,
    club_id = historical.club_id,
    is_active = historical.is_active,
    status = historical.status,
    publish_at = historical.publish_at,
    archived_at = historical.archived_at,
    preorder = historical.preorder,
    drop_at = historical.drop_at,
    sort = historical.sort,
    collection_id = historical.collection_id,
    version_id = historical.version_id,
    draft_of = historical.draft_of,
    spin_frames = historical.spin_frames,
    metadata = historical.metadata,
    early_access_until = historical.early_access_until,
    upsell_product_id = historical.upsell_product_id,
    video_url = historical.video_url,
    video_poster_url = historical.video_poster_url,
    unlock_level = historical.unlock_level,
    updated_at = now()
  FROM jsonb_populate_recordset(NULL::public.products,
       COALESCE(_snap->'products','[]'::jsonb)) historical
  WHERE p.id = historical.id;

  -- Archive live products absent from the snapshot
  UPDATE public.products p
     SET is_active = false,
         status = 'archived'::public.store_entity_status,
         updated_at = now()
   WHERE p.is_active = true
     AND NOT (p.id = ANY(_prod_ids));

  -- Inventory is NOT an editorial field. All affected variants are NOWAIT
  -- row locked above and parent products prevent concurrent phantom SKUs.
  -- Fail closed on an added, removed, reparented or duplicated variant. A
  -- missing historical variant MUST NOT be reinserted at old stock levels,
  -- and a newer live SKU MUST NOT be deleted by a catalog rollback.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'variants','[]'::jsonb)) e
    WHERE (e->>'product_id')::uuid = ANY(_prod_ids)
    GROUP BY (e->>'id')::uuid HAVING count(*) > 1
  ) OR EXISTS (
    SELECT 1 FROM public.product_variants v
    WHERE v.product_id = ANY(_prod_ids)
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'variants','[]'::jsonb)) e
        WHERE (e->>'id')::uuid = v.id AND (e->>'product_id')::uuid = v.product_id
      )
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'variants','[]'::jsonb)) e
    WHERE (e->>'product_id')::uuid = ANY(_prod_ids)
      AND NOT EXISTS (
        SELECT 1 FROM public.product_variants v
        WHERE v.id = (e->>'id')::uuid AND v.product_id = (e->>'product_id')::uuid
      )
  ) THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_VARIANT_SET_CHANGED: reconcile live SKUs without resetting stock';
  END IF;

  -- Restore only reversible catalog descriptors on matched existing SKUs.
  -- Preserve stock, reserved and current shipping/package measurements,
  -- which can have changed after the editorial snapshot was taken.
  UPDATE public.product_variants v SET
    sku = old_variant.sku,
    size = old_variant.size,
    color = old_variant.color,
    price_cents = old_variant.price_cents,
    sort = old_variant.sort,
    gtin = old_variant.gtin,
    mpn = old_variant.mpn
  FROM jsonb_populate_recordset(NULL::public.product_variants,
       COALESCE(_snap->'variants','[]'::jsonb)) old_variant
  WHERE v.id = old_variant.id
    AND v.product_id = old_variant.product_id
    AND v.product_id = ANY(_prod_ids);

  -- Product images are editorial assets (never inventory).
  DELETE FROM public.product_images WHERE product_id = ANY(_prod_ids);
  INSERT INTO public.product_images
  SELECT * FROM jsonb_populate_recordset(NULL::public.product_images, COALESCE(_snap->'images','[]'::jsonb))
  WHERE (product_id) = ANY(_prod_ids);

  -- Restore collections
  INSERT INTO public.store_collections
  SELECT * FROM jsonb_populate_recordset(NULL::public.store_collections, COALESCE(_snap->'collections','[]'::jsonb))
  ON CONFLICT (id) DO UPDATE SET
    slug = EXCLUDED.slug,
    title = EXCLUDED.title,
    subtitle = EXCLUDED.subtitle,
    hero_url = EXCLUDED.hero_url,
    sort = EXCLUDED.sort,
    status = EXCLUDED.status,
    publish_at = EXCLUDED.publish_at,
    draft_of = EXCLUDED.draft_of,
    version_id = EXCLUDED.version_id,
    updated_at = now();

  UPDATE public.store_collections c
     SET status = 'archived'::public.store_entity_status, updated_at = now()
   WHERE c.status <> 'archived'::public.store_entity_status
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'collections','[]'::jsonb)) e
        WHERE (e->>'id')::uuid = c.id
     );

  -- Restore homepage sections
  INSERT INTO public.store_homepage_sections
  SELECT * FROM jsonb_populate_recordset(NULL::public.store_homepage_sections, COALESCE(_snap->'sections','[]'::jsonb))
  ON CONFLICT (id) DO UPDATE SET
    kind = EXCLUDED.kind,
    title = EXCLUDED.title,
    payload = EXCLUDED.payload,
    sort = EXCLUDED.sort,
    status = EXCLUDED.status,
    publish_at = EXCLUDED.publish_at,
    draft_of = EXCLUDED.draft_of,
    version_id = EXCLUDED.version_id,
    updated_at = now();

  UPDATE public.store_homepage_sections s
     SET status = 'archived'::public.store_entity_status, updated_at = now()
   WHERE s.status <> 'archived'::public.store_entity_status
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'sections','[]'::jsonb)) e
        WHERE (e->>'id')::uuid = s.id
     );

  -- Repoint the active deployment
  INSERT INTO public.store_deployment(id, active_version_id, updated_by, updated_at)
    VALUES (true, _version_id, _uid, now())
    ON CONFLICT (id) DO UPDATE
      SET active_version_id = EXCLUDED.active_version_id,
          updated_by = EXCLUDED.updated_by,
          updated_at = now();

  INSERT INTO public.store_audit_log(actor, action, entity, entity_id, before, after)
    VALUES (_uid, 'rollback', 'store_deployment', _version_id,
            jsonb_build_object('previous_version_id', _prev),
            jsonb_build_object('active_version_id', _version_id, 'restored', true, 'inventory_preserved', true, 'variant_set_checked', true));

  RETURN jsonb_build_object('ok', true, 'active_version_id', _version_id, 'restored', true, 'inventory_preserved', true, 'variant_set_checked', true);
END $$;


-- Preserve the existing RPC signatures/DTOs, but make audit rows non-authoritative for replay.
CREATE OR REPLACE FUNCTION public.hitpay_confirm_config_v1(p_actor uuid,p_revision text,p_operation_key text,p_change jsonb,p_live_check text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE prior public.payment_authority_receipts_v2%ROWTYPE; s public.hitpay_settings%ROWTYPE; kind text; rail text; domain text; target text; enabled boolean;
 req jsonb; previous jsonb; nextrev text; aid uuid; result jsonb;
BEGIN
 IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'PAYMENT_CONFIG_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_revision IS NULL OR p_revision !~ '^[a-f0-9]{32}$' OR p_operation_key IS NULL OR p_operation_key !~ '^[a-f0-9]{64}$' OR jsonb_typeof(p_change) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 kind:=p_change->>'kind'; rail:=p_change->>'rail'; domain:=p_change->>'domain'; target:=p_change->>'target';
 IF kind='mode' THEN
  IF target IS NULL OR target NOT IN ('sandbox','live') OR p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'target',target) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
  IF target='live' THEN RAISE EXCEPTION 'PAYMENT_LIVE_ACTIVATION_NOT_IN_SCOPE' USING ERRCODE='42501'; END IF;
 ELSIF kind IN ('rail','domain') THEN
  IF rail IS NULL OR rail NOT IN ('hitpay','whatsapp','duitnow') OR jsonb_typeof(p_change->'enabled') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
  enabled:=(p_change->>'enabled')::boolean;
  IF kind='rail' AND p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'rail',rail,'enabled',enabled) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
  IF kind='domain' AND (domain IS NULL OR domain NOT IN ('store','memberships','boosts','flex_league','team_league') OR p_change IS DISTINCT FROM jsonb_build_object('kind',kind,'rail',rail,'domain',domain,'enabled',enabled)) THEN RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 ELSE RAISE EXCEPTION 'PAYMENT_CONFIG_INVALID'; END IF;
 PERFORM public._payment_authority_lock_v2();
 req:=jsonb_build_object('revision',p_revision,'change',p_change);
 SELECT * INTO prior FROM public.payment_authority_receipts_v2 WHERE scope='config' AND operation_key=p_operation_key;
 IF FOUND THEN
  IF prior.actor IS DISTINCT FROM p_actor OR prior.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'PAYMENT_CONFIG_REPLAY_CONFLICT'; END IF;
  RETURN prior.result||'{"replayed":true}'::jsonb;
 END IF;
 IF EXISTS(SELECT 1 FROM public.admin_audit_log WHERE action='hitpay.config_confirmed_v1' AND metadata->>'operation_key'=p_operation_key) THEN RAISE EXCEPTION 'PAYMENT_LEGACY_RECEIPT_RECONCILIATION_REQUIRED'; END IF;
 SELECT * INTO s FROM public.hitpay_settings WHERE id=1 FOR UPDATE NOWAIT;
 IF NOT FOUND OR s.mode IS NULL OR s.mode NOT IN ('sandbox','live') THEN RAISE EXCEPTION 'PAYMENT_CONFIG_MISSING'; END IF;
 IF public.hitpay_config_revision_v1() IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'PAYMENT_CONFIG_STALE' USING ERRCODE='40001'; END IF;
 IF kind IN ('rail','domain') AND rail='hitpay' AND enabled AND s.mode='live' THEN RAISE EXCEPTION 'PAYMENT_CONFIG_USE_EXPLICIT_MODE_FLOW'; END IF;
 previous:=CASE kind WHEN 'mode' THEN jsonb_build_object('kind',kind,'target',s.mode)
 WHEN 'rail' THEN jsonb_build_object('kind',kind,'rail',rail,'enabled',CASE rail WHEN 'hitpay' THEN s.hitpay_enabled WHEN 'whatsapp' THEN s.whatsapp_enabled ELSE s.duitnow_enabled END)
 ELSE CASE WHEN jsonb_typeof(s.domain_rules->domain->rail)='boolean' THEN jsonb_build_object('kind',kind,'domain',domain,'rail',rail,'enabled',s.domain_rules->domain->rail) ELSE NULL END END;
 INSERT INTO public.payment_authority_context_v2 VALUES(txid_current(),'config',p_actor,NULL,p_operation_key,req);
 IF kind='mode' THEN PERFORM public.hitpay_admin_set_mode(target,p_actor,NULL);
 ELSIF kind='rail' THEN PERFORM public.admin_update_payment_rail(p_actor,rail,enabled);
 ELSE PERFORM public.admin_update_domain_rule(p_actor,domain,rail,enabled); END IF;
 nextrev:=public.hitpay_config_revision_v1();
 INSERT INTO public.admin_audit_log(actor_id,action,resource_type,resource_id,metadata)
 VALUES(p_actor,'hitpay.config_confirmed_v1','hitpay_settings','1',jsonb_build_object('operation_key',p_operation_key,'before_revision',p_revision,'after_revision',nextrev,'change',p_change,'previous_change',previous)) RETURNING id INTO aid;
 result:=jsonb_build_object('receipt_id',aid,'revision',nextrev,'replayed',false);
 INSERT INTO public.payment_authority_receipts_v2 VALUES('config',p_operation_key,p_actor,NULL,req,result);
 DELETE FROM public.payment_authority_context_v2 WHERE xid=txid_current();
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.admin_confirm_product_payment_rails_v1(p_actor uuid,p_product_id uuid,p_rails jsonb,p_revision text,p_configuration_revision text,p_key text,p_effective jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k text:='product-rails:v1:'||p_key; req jsonb; prior public.payment_authority_receipts_v2%ROWTYPE; snap jsonb; receipt jsonb; after_rev text; result jsonb;
BEGIN
 IF public._payment_staff_v2(p_actor) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_product_id IS NULL OR p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$' OR p_revision IS NULL OR p_revision !~ '^[a-f0-9]{32}$' OR p_configuration_revision IS NULL OR p_configuration_revision !~ '^[a-f0-9]{32}$'
 OR NOT public._payment_rail_shape_v2(p_rails) OR NOT public._payment_rail_shape_v2(p_effective) THEN RAISE EXCEPTION 'invalid_rails_or_revision'; END IF;
 -- p_effective remains accepted for DTO compatibility only; it is never readiness authority.
 PERFORM public._payment_authority_lock_v2();
 req:=jsonb_build_object('rails',p_rails,'revision',p_revision,'configuration_revision',p_configuration_revision);
 SELECT * INTO prior FROM public.payment_authority_receipts_v2 WHERE scope='product' AND operation_key=k;
 IF FOUND THEN
  IF prior.actor IS DISTINCT FROM p_actor OR prior.target IS DISTINCT FROM p_product_id OR prior.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'operation_key_conflict'; END IF;
  RETURN prior.result||'{"replayed":true}'::jsonb;
 END IF;
 IF EXISTS(SELECT 1 FROM public.store_audit_log WHERE idempotency_key=k) THEN RAISE EXCEPTION 'PAYMENT_LEGACY_RECEIPT_RECONCILIATION_REQUIRED'; END IF;
 PERFORM 1 FROM public.products WHERE id=p_product_id FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'product_not_found'; END IF;
 snap:=public.admin_product_rail_snapshot_v1(p_product_id);
 IF snap->>'revision' IS DISTINCT FROM p_revision OR snap->>'configuration_revision' IS DISTINCT FROM p_configuration_revision THEN RAISE EXCEPTION 'stale_preview' USING ERRCODE='40001'; END IF;
 IF (snap->>'boost')::boolean AND p_rails<>'{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb THEN RAISE EXCEPTION 'rail_not_allowed_for_domain'; END IF;
 INSERT INTO public.payment_authority_context_v2 VALUES(txid_current(),'product',p_actor,p_product_id,k,req);
 receipt:=public.admin_set_product_payment_rails_atomic(p_actor,p_product_id,p_rails);
 after_rev:=public.admin_product_rail_snapshot_v1(p_product_id)->>'revision';
 UPDATE public.store_audit_log SET idempotency_key=k,omni_product_request=jsonb_build_object('request',req,'after_revision',after_rev)
 WHERE id=(receipt->>'audit_id')::uuid AND actor=p_actor AND entity_id=p_product_id AND action='store.product_payment_rails_updated';
 IF NOT FOUND THEN RAISE EXCEPTION 'product_rails_audit_missing'; END IF;
 result:=jsonb_build_object('audit_id',receipt->>'audit_id','replayed',false,'revision',after_rev);
 INSERT INTO public.payment_authority_receipts_v2 VALUES('product',k,p_actor,p_product_id,req,result);
 DELETE FROM public.payment_authority_context_v2 WHERE xid=txid_current();
 RETURN result;
END $$;
-- Preserve ordinary audit writers but protect the two reserved authority namespaces.
CREATE FUNCTION public._payment_admin_audit_guard_v2() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN IF OLD.action='hitpay.config_confirmed_v1' THEN RAISE EXCEPTION 'PAYMENT_RECEIPT_IMMUTABLE' USING ERRCODE='42501'; END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.action='hitpay.config_confirmed_v1' AND (TG_OP<>'INSERT' OR NOT EXISTS(SELECT 1 FROM public.payment_authority_context_v2 c WHERE c.xid=txid_current() AND c.scope='config' AND c.actor=NEW.actor_id AND c.operation_key=NEW.metadata->>'operation_key')) THEN RAISE EXCEPTION 'PAYMENT_RECEIPT_CONTEXT_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public._payment_store_audit_guard_v2() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' THEN
   IF OLD.action='store.product_payment_rails_updated' OR coalesce(OLD.idempotency_key,'') LIKE 'product-rails:%' THEN RAISE EXCEPTION 'PAYMENT_RECEIPT_IMMUTABLE' USING ERRCODE='42501'; END IF;
   RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.action='store.product_payment_rails_updated' OR coalesce(OLD.idempotency_key,'') LIKE 'product-rails:%' THEN
   IF OLD.action IS DISTINCT FROM NEW.action OR OLD.actor IS DISTINCT FROM NEW.actor OR OLD.entity_id IS DISTINCT FROM NEW.entity_id OR coalesce(OLD.idempotency_key,'') LIKE 'product-rails:v1:%'
    OR NOT EXISTS(SELECT 1 FROM public.payment_authority_context_v2 c WHERE c.xid=txid_current() AND c.scope='product' AND c.actor=NEW.actor AND c.target=NEW.entity_id AND c.operation_key=NEW.idempotency_key) THEN
    RAISE EXCEPTION 'PAYMENT_RECEIPT_IMMUTABLE' USING ERRCODE='42501';
   END IF;
  END IF;
 END IF;
 IF NEW.action='store.product_payment_rails_updated' OR coalesce(NEW.idempotency_key,'') LIKE 'product-rails:%' THEN
  IF NEW.action IS DISTINCT FROM 'store.product_payment_rails_updated' OR NOT EXISTS(SELECT 1 FROM public.payment_authority_context_v2 c WHERE c.xid=txid_current() AND c.scope='product' AND c.actor=NEW.actor AND c.target=NEW.entity_id) THEN
   RAISE EXCEPTION 'PAYMENT_RECEIPT_CONTEXT_REQUIRED' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payment_admin_audit_guard_v2 BEFORE INSERT OR UPDATE OR DELETE ON public.admin_audit_log FOR EACH ROW EXECUTE FUNCTION public._payment_admin_audit_guard_v2();
CREATE TRIGGER payment_store_audit_guard_v2 BEFORE INSERT OR UPDATE OR DELETE ON public.store_audit_log FOR EACH ROW EXECUTE FUNCTION public._payment_store_audit_guard_v2();


CREATE OR REPLACE FUNCTION public.sync_public_payment_methods()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_hitpay_ready boolean;
  v_duitnow_ready boolean;
  v_whatsapp_ready boolean;
BEGIN
  -- Stored/realtime projection is conservative: fallback expiry cannot be represented by a stored boolean.
  v_hitpay_ready := false;

  v_duitnow_ready := false;
  v_whatsapp_ready := false;

  INSERT INTO public.public_payment_methods (
    id,
    hitpay_enabled,
    whatsapp_enabled,
    duitnow_enabled,
    hitpay_ready,
    duitnow_ready,
    whatsapp_ready,
    whatsapp_number,
    duitnow_qr_image_url,
    duitnow_account_name,
    duitnow_account_number,
    domain_rules,
    updated_at
  )
  VALUES (
    1,
    NEW.hitpay_enabled,
    NEW.whatsapp_enabled,
    NEW.duitnow_enabled,
    v_hitpay_ready,
    v_duitnow_ready,
    v_whatsapp_ready,
    NULL,
    NULL,
    NULL,
    NULL,
    NEW.domain_rules,
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    hitpay_enabled = EXCLUDED.hitpay_enabled,
    whatsapp_enabled = EXCLUDED.whatsapp_enabled,
    duitnow_enabled = EXCLUDED.duitnow_enabled,
    hitpay_ready = EXCLUDED.hitpay_ready,
    duitnow_ready = EXCLUDED.duitnow_ready,
    whatsapp_ready = EXCLUDED.whatsapp_ready,
    whatsapp_number = EXCLUDED.whatsapp_number,
    duitnow_qr_image_url = EXCLUDED.duitnow_qr_image_url,
    duitnow_account_name = EXCLUDED.duitnow_account_name,
    duitnow_account_number = EXCLUDED.duitnow_account_number,
    domain_rules = EXCLUDED.domain_rules,
    updated_at = now();

  RETURN NEW;
END;
$$;

-- R45 versioned nonsecret read; same predicates as the catalog guard.
CREATE FUNCTION public.admin_payment_configuration_authority_v2() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.hitpay_settings%ROWTYPE; manual public.hitpay_settings%ROWTYPE; rev text; hp boolean; wa boolean; dn boolean; evidence jsonb:=null; rules jsonb:='{}'::jsonb; d text; r jsonb; enabled jsonb; configured jsonb;
BEGIN
 SELECT * INTO s FROM public.hitpay_settings WHERE id=1;
 IF NOT FOUND OR s.mode IS DISTINCT FROM 'sandbox' OR s.hitpay_enabled IS NULL OR s.whatsapp_enabled IS NULL OR s.duitnow_enabled IS NULL THEN RETURN NULL; END IF;
 rev:=public.hitpay_config_revision_v1();
 hp:=public._payment_vault_ready_v2(s.mode);
 IF hp THEN evidence:=jsonb_build_object('source','vault','mode',s.mode,'revision',rev); END IF;
 manual:=s; manual.whatsapp_enabled:=true; manual.duitnow_enabled:=true;
 wa:=public._payment_whatsapp_ready_v2(manual); dn:=public._payment_duitnow_ready_v2(manual);
 FOR d IN SELECT unnest(ARRAY['store','memberships','boosts','flex_league','team_league']) LOOP
  r:=CASE WHEN d IN ('memberships','boosts') THEN '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb WHEN public._payment_rail_shape_v2(s.domain_rules->d) THEN s.domain_rules->d ELSE '{"hitpay":false,"whatsapp":false,"duitnow":false}'::jsonb END;
  rules:=rules||jsonb_build_object(d,r);
 END LOOP;
 enabled:=jsonb_build_object('hitpay',s.hitpay_enabled,'whatsapp',s.whatsapp_enabled,'duitnow',s.duitnow_enabled);
 configured:=jsonb_build_object('hitpay',hp,'whatsapp',wa,'duitnow',dn);
 RETURN jsonb_build_object('control_plane_version','vault-control-v1','accepting_new_payments',false,'authority_version','payment-authority-v2','revision',rev,'mode',s.mode,'enabled',enabled,'configured',configured,'ready',jsonb_build_object('hitpay',s.hitpay_enabled AND hp,'whatsapp',s.whatsapp_enabled AND wa,'duitnow',s.duitnow_enabled AND dn),'domain_rules',rules,'hitpay_evidence',evidence);
END $$;
REVOKE ALL ON FUNCTION public.admin_payment_configuration_authority_v2() FROM PUBLIC,anon,authenticated,service_role,authenticator,sandbox_exec;
GRANT EXECUTE ON FUNCTION public.admin_payment_configuration_authority_v2() TO service_role;
-- R90: one transaction for all supplied credential slots; no provider or mode activation.
CREATE FUNCTION public.admin_save_hitpay_credentials_v2(p_actor uuid,p_revision text,p_mode text,p_values jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='3s' AS $$
DECLARE k text; v text; slots text[]:=ARRAY[]::text[]; n integer; distinct_n integer; receipt jsonb;
BEGIN
 IF public._payment_admin_v2(p_actor) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'PAYMENT_ADMIN_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_mode IS NULL OR p_mode NOT IN ('sandbox','live') OR jsonb_typeof(p_values) IS DISTINCT FROM 'object' OR p_values='{}'::jsonb
   OR p_values-'api_key'-'salt'-'standby_salt'<>'{}'::jsonb THEN RAISE EXCEPTION 'PAYMENT_CREDENTIAL_INPUT_INVALID' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(p_values) q WHERE jsonb_typeof(q.value)<>'string' OR char_length(q.value#>>'{}') NOT BETWEEN 8 AND 512 OR q.value#>>'{}' ~ '[[:space:]]') THEN RAISE EXCEPTION 'PAYMENT_CREDENTIAL_INPUT_INVALID' USING ERRCODE='22023'; END IF;
 SELECT count(*),count(DISTINCT value) INTO n,distinct_n FROM jsonb_each_text(p_values);
 IF n<>distinct_n THEN RAISE EXCEPTION 'PAYMENT_CREDENTIAL_INPUT_INVALID' USING ERRCODE='22023'; END IF;
 PERFORM public._payment_authority_lock_v2();
 IF public.admin_payment_configuration_authority_v2()->>'control_plane_version' IS DISTINCT FROM 'vault-control-v1'
   OR public.admin_payment_configuration_authority_v2()->'accepting_new_payments' IS DISTINCT FROM 'false'::jsonb THEN RAISE EXCEPTION 'PAYMENT_CONTROL_UNAVAILABLE' USING ERRCODE='42501'; END IF;
 IF p_revision IS NULL OR p_revision IS DISTINCT FROM public.hitpay_config_revision_v1() THEN RAISE EXCEPTION 'PAYMENT_CONFIG_STALE' USING ERRCODE='40001'; END IF;
 BEGIN
  FOR k,v IN SELECT key,value FROM jsonb_each_text(p_values) ORDER BY key LOOP
   receipt:=public.hitpay_admin_set_secret(p_mode||'_'||k,v,p_actor);
   IF receipt->>'slot' IS DISTINCT FROM p_mode||'_'||k OR receipt->>'last4' IS DISTINCT FROM right(v,4) THEN RAISE EXCEPTION 'PAYMENT_CREDENTIAL_RECEIPT_INVALID'; END IF;
   slots:=array_append(slots,p_mode||'_'||k);
  END LOOP;
 EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'PAYMENT_CREDENTIAL_SAVE_REFUSED';
 END;
 RETURN jsonb_build_object('ok',true,'slots',to_jsonb(slots));
END $$;
REVOKE ALL ON FUNCTION public.admin_save_hitpay_credentials_v2(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,authenticator,sandbox_exec;
GRANT EXECUTE ON FUNCTION public.admin_save_hitpay_credentials_v2(uuid,text,text,jsonb) TO service_role;
-- Separate runtime acceptance plane: fail closed even if configured credentials exist.
CREATE FUNCTION public.admin_payment_readiness_v2() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT (public.admin_payment_configuration_authority_v2()-'control_plane_version') || jsonb_build_object('configured','{"hitpay":false,"whatsapp":false,"duitnow":false}'::jsonb,'ready','{"hitpay":false,"whatsapp":false,"duitnow":false}'::jsonb,'hitpay_evidence',NULL)
$$;
REVOKE ALL ON FUNCTION public.admin_payment_readiness_v2() FROM PUBLIC,anon,authenticated,service_role,authenticator,sandbox_exec;
GRANT EXECUTE ON FUNCTION public.admin_payment_readiness_v2() TO service_role;
-- Review the actual effective role graph and unexpected default grants before version allocation.

CREATE OR REPLACE FUNCTION public.get_public_payment_methods()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a jsonb:=public.admin_payment_readiness_v2(); s public.hitpay_settings%ROWTYPE;
BEGIN
 IF a IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO s FROM public.hitpay_settings WHERE id=1; IF NOT FOUND THEN RETURN NULL; END IF;
 -- Projection is a realtime hint; availability is derived at read time.
 RETURN jsonb_build_object('authority_version','payment-authority-v2','hitpay_enabled',a->'enabled'->'hitpay','whatsapp_enabled',a->'enabled'->'whatsapp','duitnow_enabled',a->'enabled'->'duitnow',
  'hitpay_ready',a->'ready'->'hitpay','whatsapp_ready',a->'ready'->'whatsapp','duitnow_ready',a->'ready'->'duitnow',
  'hitpay_ready_until',CASE WHEN a->'ready'->'hitpay'='true'::jsonb AND a->'hitpay_evidence'->>'source'='env' THEN a->'hitpay_evidence'->'expires_at' ELSE 'null'::jsonb END,
  'whatsapp_number',CASE WHEN a->'ready'->'whatsapp'='true'::jsonb THEN s.whatsapp_number ELSE NULL END,
  'duitnow_qr_image_url',CASE WHEN a->'ready'->'duitnow'='true'::jsonb THEN s.duitnow_qr_image_url ELSE NULL END,
  'duitnow_account_name',CASE WHEN a->'ready'->'duitnow'='true'::jsonb THEN s.duitnow_account_name ELSE NULL END,
  'duitnow_account_number',CASE WHEN a->'ready'->'duitnow'='true'::jsonb AND nullif(btrim(s.duitnow_account_number),'') IS NOT NULL THEN '****'||right(regexp_replace(s.duitnow_account_number,'\s','','g'),4) ELSE NULL END,
  'domain_rules',a->'domain_rules','updated_at',statement_timestamp());
END $$;

-- Exact installed role graph/owner/ACL review required. Narrow only payment-owned DML, preserve SELECT and unrelated audit operations.
DO $acl$ DECLARE t text; r text; column_rec record; role_sql text; v text; f record; BEGIN
 FOREACH t IN ARRAY ARRAY['hitpay_settings','hitpay_secret_meta','public_payment_methods','store_duitnow_qr_history','payment_authority_epoch_v2','payment_fallback_evidence_v2','payment_authority_context_v2','payment_authority_receipts_v2'] LOOP
  FOR r IN SELECT 'PUBLIC' UNION ALL SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec','authenticator','ilwir_payment_readiness_issuer') LOOP
   role_sql:=CASE WHEN r='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(r) END;
   EXECUTE format('REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON TABLE public.%I FROM %s',t,role_sql);
   IF t LIKE 'payment_%_v2' THEN EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %s',t,role_sql); END IF;
   FOR column_rec IN SELECT attname FROM pg_attribute WHERE attrelid=to_regclass('public.'||t) AND attnum>0 AND NOT attisdropped LOOP
    EXECUTE format('REVOKE INSERT (%I), UPDATE (%I), REFERENCES (%I) ON TABLE public.%I FROM %s',column_rec.attname,column_rec.attname,column_rec.attname,t,role_sql);
   END LOOP;
   IF r<>'PUBLIC' THEN
    FOREACH v IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
     IF has_table_privilege(r,'public.'||t,v) THEN RAISE EXCEPTION 'PAYMENT_EFFECTIVE_TABLE_WRITE_DRIFT % % %',t,r,v; END IF;
    END LOOP;
    IF t LIKE 'payment_%_v2' AND (has_table_privilege(r,'public.'||t,'SELECT') OR has_any_column_privilege(r,'public.'||t,'SELECT')) THEN RAISE EXCEPTION 'PAYMENT_PRIVATE_READ_DRIFT % %',t,r; END IF;
    FOREACH v IN ARRAY ARRAY['INSERT','UPDATE','REFERENCES'] LOOP
     IF has_any_column_privilege(r,'public.'||t,v) THEN RAISE EXCEPTION 'PAYMENT_EFFECTIVE_COLUMN_WRITE_DRIFT % % %',t,r,v; END IF;
    END LOOP;
    IF pg_has_role((SELECT oid FROM pg_roles WHERE rolname=r),(SELECT relowner FROM pg_class WHERE oid=to_regclass('public.'||t)),'MEMBER') THEN RAISE EXCEPTION 'PAYMENT_OWNER_MEMBERSHIP_DRIFT % %',t,r; END IF;
   END IF;
  END LOOP;
 END LOOP;
 -- Stop for unexpected direct grants outside the reviewed role set. Owner must disposition these.
 IF EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
   WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('hitpay_settings','hitpay_secret_meta','public_payment_methods','store_duitnow_qr_history','payment_authority_epoch_v2','payment_fallback_evidence_v2','payment_authority_context_v2','payment_authority_receipts_v2')
   AND a.grantee<>c.relowner AND (c.relname LIKE 'payment_%_v2' OR a.privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'))) THEN RAISE EXCEPTION 'PAYMENT_UNREVIEWED_NAMED_TABLE_ACL'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_attribute at ON at.attrelid=c.oid CROSS JOIN LATERAL aclexplode(at.attacl) a
   WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('hitpay_settings','hitpay_secret_meta','public_payment_methods','store_duitnow_qr_history','payment_authority_epoch_v2','payment_fallback_evidence_v2','payment_authority_context_v2','payment_authority_receipts_v2')
   AND at.attnum>0 AND NOT at.attisdropped AND a.grantee<>c.relowner AND (c.relname LIKE 'payment_%_v2' OR a.privilege_type IN ('INSERT','UPDATE','REFERENCES'))) THEN RAISE EXCEPTION 'PAYMENT_UNREVIEWED_NAMED_COLUMN_ACL'; END IF;
 -- Protect audit history from TRUNCATE without changing unrelated INSERT/UPDATE operations.
 FOR r IN SELECT 'PUBLIC' UNION ALL SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec','authenticator','ilwir_payment_readiness_issuer') LOOP
  role_sql:=CASE WHEN r='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(r) END;
  EXECUTE format('REVOKE TRUNCATE ON TABLE public.admin_audit_log,public.store_audit_log FROM %s',role_sql);
  IF r<>'PUBLIC' AND (has_table_privilege(r,'public.admin_audit_log','TRUNCATE') OR has_table_privilege(r,'public.store_audit_log','TRUNCATE')) THEN RAISE EXCEPTION 'PAYMENT_AUDIT_TRUNCATE_DRIFT %',r; END IF;
 END LOOP;
 -- Revoke every overload of owner-only legacy/settings helper paths, not just the intended signature.
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('hitpay_admin_set_mode','admin_update_payment_rail','admin_update_domain_rule','admin_set_product_payment_rails_atomic','guard_paid_product_rails','guard_paid_variant_rails','guard_paid_package_rails_v2','guard_product_rail_authority_v1','sync_public_payment_methods')
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec','authenticator','ilwir_payment_readiness_issuer') LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I',f.sig,r);
   IF has_function_privilege(r,f.sig::text,'EXECUTE') THEN RAISE EXCEPTION 'PAYMENT_EFFECTIVE_LEGACY_EXECUTE_DRIFT % %',f.sig,r; END IF;
  END LOOP;
 END LOOP;
END $acl$;
-- Private functions: no general API-role execution; only exact issuer RPCs and existing vetted wrappers.
DO $helpers$ DECLARE f record; r text; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND (p.proname LIKE '\_payment\_%\_v2' ESCAPE '\' OR p.proname IN ('record_payment_fallback_readiness_v2','invalidate_payment_fallback_readiness_v2'))
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec','authenticator','ilwir_payment_readiness_issuer') LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I',f.sig,r);
   IF has_function_privilege(r,f.sig::text,'EXECUTE') THEN RAISE EXCEPTION 'PAYMENT_PRIVATE_EXECUTE_DRIFT % %',f.sig,r; END IF;
  END LOOP;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.pronamespace='public'::regnamespace
   AND (p.proname LIKE '\_payment\_%\_v2' ESCAPE '\' OR p.proname IN ('record_payment_fallback_readiness_v2','invalidate_payment_fallback_readiness_v2','hitpay_admin_set_mode','admin_update_payment_rail','admin_update_domain_rule','admin_set_product_payment_rails_atomic','guard_paid_product_rails','guard_paid_variant_rails','guard_paid_package_rails_v2','guard_product_rail_authority_v1','sync_public_payment_methods'))
   AND a.privilege_type='EXECUTE' AND a.grantee<>p.proowner) THEN RAISE EXCEPTION 'PAYMENT_UNREVIEWED_NAMED_HELPER_EXECUTE'; END IF;
END $helpers$;
-- Exact issuer read of the nonsecret revision is needed to bind its attestation; never grant credentials.
-- No issuer grants; dedicated environment fallback remains unimplemented.
-- Projection only, not authoritative readiness. The read RPC computes fallback validity at read time.
UPDATE public.public_payment_methods p SET hitpay_ready=false,whatsapp_ready=false,duitnow_ready=false,whatsapp_number=NULL,duitnow_qr_image_url=NULL,duitnow_account_name=NULL,duitnow_account_number=NULL WHERE p.id=1;
-- Actual owner/issuer role, schema usage, inherited/extra named grants, public projection refresh,
-- trusted runtime issuer integration, fallback rotation invalidation, all overloads and legacy receipt
-- reconciliation must be independently verified BEFORE a final migration version is allocated.
-- No permission broadened here. Existing vetted wrapper EXECUTE ACLs remain subject to native preflight.
DO $r89_assert$ DECLARE a jsonb; c jsonb; p jsonb; f regprocedure; r text; off constant jsonb:='{"hitpay":false,"whatsapp":false,"duitnow":false}'; BEGIN
 a:=public.admin_payment_configuration_authority_v2(); c:=public.admin_payment_readiness_v2(); p:=public.get_public_payment_methods();
 IF a->>'control_plane_version' IS DISTINCT FROM 'vault-control-v1' OR a->'accepting_new_payments' IS DISTINCT FROM 'false'::jsonb OR a->'configured'->'hitpay' IS DISTINCT FROM 'true'::jsonb OR a->'hitpay_evidence'->>'source' IS DISTINCT FROM 'vault' THEN RAISE EXCEPTION 'R89_CONTROL_READ'; END IF;
 IF c->'ready' IS DISTINCT FROM off OR c->'configured' IS DISTINCT FROM off OR c->'hitpay_evidence' IS DISTINCT FROM 'null'::jsonb OR p->'hitpay_ready' IS DISTINCT FROM 'false'::jsonb OR p->'whatsapp_ready' IS DISTINCT FROM 'false'::jsonb OR p->'duitnow_ready' IS DISTINCT FROM 'false'::jsonb OR p->'whatsapp_number' IS DISTINCT FROM 'null'::jsonb OR p->'duitnow_qr_image_url' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'R89_CUSTOMER_GATE'; END IF;
 IF a->'domain_rules'->'memberships' IS DISTINCT FROM '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb OR a->'domain_rules'->'boosts' IS DISTINCT FROM '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb THEN RAISE EXCEPTION 'R89_DOMAIN_LOCK'; END IF;
 FOREACH f IN ARRAY ARRAY['public.admin_save_hitpay_credentials_v2(uuid,text,text,jsonb)'::regprocedure,'public.admin_update_whatsapp_duitnow_v2(uuid,text,text,text,text,text)'::regprocedure,'public.admin_payment_configuration_authority_v2()'::regprocedure,'public.admin_payment_readiness_v2()'::regprocedure,'public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text)'::regprocedure,'public.admin_confirm_product_payment_rails_v1(uuid,uuid,jsonb,text,text,text,jsonb)'::regprocedure] LOOP
 IF NOT has_function_privilege('service_role',f,'EXECUTE') OR NOT (SELECT prosecdef AND pg_get_userbyid(proowner)='postgres' FROM pg_proc WHERE oid=f) THEN RAISE EXCEPTION 'R89_WRAPPER_ACL %',f; END IF;
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec','authenticator') LOOP IF has_function_privilege(r,f,'EXECUTE') THEN RAISE EXCEPTION 'R89_UNEXPECTED_EXECUTE % %',f,r; END IF; END LOOP;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.payment_fallback_evidence_v2) OR EXISTS(SELECT 1 FROM public.public_payment_methods WHERE hitpay_ready OR whatsapp_ready OR duitnow_ready OR whatsapp_number IS NOT NULL OR duitnow_qr_image_url IS NOT NULL OR duitnow_account_name IS NOT NULL OR duitnow_account_number IS NOT NULL) THEN RAISE EXCEPTION 'R89_PROJECTION_OR_FALLBACK'; END IF;
END $r89_assert$;
COMMIT;
