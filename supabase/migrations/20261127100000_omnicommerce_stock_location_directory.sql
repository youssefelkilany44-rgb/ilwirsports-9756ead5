-- D04 partial foundation: private stock-location metadata and operation receipts.
-- No quantity, allocation, procurement, generic audit, event or historical data changes.
-- Forward-only proposal. Install only after target-version review by the migration owner.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '45s';

DO $preflight$
BEGIN
  IF current_user IN ('anon','authenticated','service_role')
     OR current_setting('server_encoding') <> 'UTF8'
     OR to_regclass('public.user_roles') IS NULL
     OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
     OR to_regprocedure('auth.role()') IS NULL THEN
    RAISE EXCEPTION 'STOCK_LOCATION_PREREQUISITE_MISSING';
  END IF;
END
$preflight$;

CREATE FUNCTION public.store_stock_location_name_valid_v1(p_name text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
  SELECT p_name IS NOT NULL
    AND char_length(p_name) BETWEEN 1 AND 120
    AND p_name = btrim(p_name,
      U&'\0009\000A\000B\000C\000D\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
    AND p_name COLLATE pg_catalog."C" !~ U&'[\0001-\001F\007F-\009F\2028\2029]';
$fn$;

CREATE FUNCTION public.store_stock_location_snapshot_valid_v1(p_value jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $fn$
DECLARE k text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) IS DISTINCT FROM 'object'
     OR NOT (p_value ?& ARRAY['id','code','name','is_active','version','created_at','updated_at']) THEN
    RETURN false;
  END IF;
  FOR k IN SELECT jsonb_object_keys(p_value) LOOP
    IF k <> ALL(ARRAY['id','code','name','is_active','version','created_at','updated_at']) THEN
      RETURN false;
    END IF;
  END LOOP;
  IF jsonb_typeof(p_value->'id') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_value->'code') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_value->'name') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_value->'is_active') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_value->'version') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_value->'created_at') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_value->'updated_at') IS DISTINCT FROM 'string' THEN RETURN false; END IF;
  IF (p_value->>'id') COLLATE pg_catalog."C" !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR (p_value->>'code') COLLATE pg_catalog."C" !~ '^[a-z0-9][a-z0-9_-]{0,31}$'
     OR NOT public.store_stock_location_name_valid_v1(p_value->>'name')
     OR (p_value->>'version') COLLATE pg_catalog."C" !~ '^[1-9][0-9]{0,18}$'
     OR (p_value->>'created_at') COLLATE pg_catalog."C" !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?[+]00:00$'
     OR (p_value->>'updated_at') COLLATE pg_catalog."C" !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?[+]00:00$' THEN
    RETURN false;
  END IF;
  RETURN (p_value->>'version')::numeric <= 9223372036854775807;
END
$fn$;

CREATE FUNCTION public.store_stock_location_request_valid_v1(p_value jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $fn$
DECLARE op text; k text; allowed text[];
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_value->'operation') IS DISTINCT FROM 'string' THEN RETURN false; END IF;
  op := p_value->>'operation';
  CASE op
    WHEN 'create' THEN allowed := ARRAY['operation','code','name','expected'];
    WHEN 'edit' THEN allowed := ARRAY['operation','location_id','name','expected'];
    WHEN 'deactivate','reactivate' THEN allowed := ARRAY['operation','location_id','expected'];
    ELSE RETURN false;
  END CASE;
  IF NOT (p_value ?& allowed) THEN RETURN false; END IF;
  FOR k IN SELECT jsonb_object_keys(p_value) LOOP
    IF k <> ALL(allowed) THEN RETURN false; END IF;
  END LOOP;
  IF op IN ('create','edit') THEN
    IF jsonb_typeof(p_value->'name') IS DISTINCT FROM 'string'
       OR NOT public.store_stock_location_name_valid_v1(p_value->>'name') THEN RETURN false; END IF;
  END IF;
  IF op='create' THEN
    RETURN jsonb_typeof(p_value->'code') IS NOT DISTINCT FROM 'string'
      AND (p_value->>'code') COLLATE pg_catalog."C" ~ '^[a-z0-9][a-z0-9_-]{0,31}$'
      AND jsonb_typeof(p_value->'expected') IS NOT DISTINCT FROM 'null';
  END IF;
  IF jsonb_typeof(p_value->'location_id') IS DISTINCT FROM 'string'
     OR NOT public.store_stock_location_snapshot_valid_v1(p_value->'expected') THEN RETURN false; END IF;
  RETURN (p_value->>'location_id') = (p_value->'expected'->>'id');
END
$fn$;

CREATE TABLE public.store_stock_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE
    CHECK (code COLLATE pg_catalog."C" ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  name text NOT NULL CHECK (public.store_stock_location_name_valid_v1(name)),
  is_active boolean NOT NULL DEFAULT true,
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.store_stock_location_operations (
  receipt_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_key text NOT NULL UNIQUE
    CHECK (operation_key COLLATE pg_catalog."C" ~ '^[0-9a-f]{64}$'),
  actor_id uuid NOT NULL,
  location_id uuid NOT NULL REFERENCES public.store_stock_locations(id) ON DELETE RESTRICT,
  request jsonb NOT NULL CHECK (public.store_stock_location_request_valid_v1(request)),
  before_snapshot jsonb
    CHECK (before_snapshot IS NULL OR public.store_stock_location_snapshot_valid_v1(before_snapshot)),
  after_snapshot jsonb NOT NULL CHECK (public.store_stock_location_snapshot_valid_v1(after_snapshot)),
  recorded_at timestamptz NOT NULL
);
CREATE INDEX store_stock_location_operations_location_idx
  ON public.store_stock_location_operations(location_id,receipt_id);

ALTER TABLE public.store_stock_locations OWNER TO postgres;
ALTER TABLE public.store_stock_location_operations OWNER TO postgres;
ALTER TABLE public.store_stock_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_stock_location_operations ENABLE ROW LEVEL SECURITY;
-- No direct API/service table access, including BYPASSRLS service credentials.
REVOKE ALL ON public.store_stock_locations,public.store_stock_location_operations
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.store_stock_location_receipt_immutable_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
  RAISE EXCEPTION 'STOCK_LOCATION_RECEIPT_IMMUTABLE' USING ERRCODE='42501';
END
$fn$;
CREATE TRIGGER store_stock_location_receipt_immutable_v1
  BEFORE UPDATE OR DELETE ON public.store_stock_location_operations
  FOR EACH ROW EXECUTE FUNCTION public.store_stock_location_receipt_immutable_v1();
CREATE TRIGGER store_stock_location_receipt_no_truncate_v1
  BEFORE TRUNCATE ON public.store_stock_location_operations
  FOR EACH STATEMENT EXECUTE FUNCTION public.store_stock_location_receipt_immutable_v1();

CREATE FUNCTION public.store_stock_location_identity_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.code IS DISTINCT FROM OLD.code
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR OLD.version=9223372036854775807 OR NEW.version IS DISTINCT FROM OLD.version+1 THEN
    RAISE EXCEPTION 'STOCK_LOCATION_IDENTITY_OR_VERSION_IMMUTABLE' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER store_stock_location_identity_v1
  BEFORE UPDATE ON public.store_stock_locations
  FOR EACH ROW EXECUTE FUNCTION public.store_stock_location_identity_v1();

CREATE FUNCTION public.store_stock_location_row_v1(p_row public.store_stock_locations)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' SET timezone='UTC' AS $fn$
  SELECT jsonb_build_object('id',p_row.id,'code',p_row.code,'name',p_row.name,
    'is_active',p_row.is_active,'version',p_row.version::text,
    'created_at',p_row.created_at,'updated_at',p_row.updated_at);
$fn$;

CREATE FUNCTION public.store_stock_location_staff_v1(p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
  SELECT p_actor IS NOT NULL AND auth.role() IS NOT DISTINCT FROM 'service_role'
    AND coalesce((public.has_role(p_actor,'admin'::public.app_role)
      OR public.has_role(p_actor,'super_admin'::public.app_role)
      OR public.has_role(p_actor,'store_manager'::public.app_role)),false);
$fn$;

CREATE FUNCTION public.store_stock_location_receipt_valid_v1(p_row public.store_stock_location_operations)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' SET timezone='UTC' AS $fn$
DECLARE op text; expected_after jsonb; previous_version bigint;
BEGIN
  IF p_row.receipt_id IS NULL OR p_row.actor_id IS NULL OR p_row.location_id IS NULL
     OR p_row.recorded_at IS NULL OR p_row.operation_key IS NULL
     OR p_row.operation_key COLLATE pg_catalog."C" !~ '^[0-9a-f]{64}$'
     OR NOT public.store_stock_location_request_valid_v1(p_row.request)
     OR NOT public.store_stock_location_snapshot_valid_v1(p_row.after_snapshot)
     OR p_row.after_snapshot->>'id' IS DISTINCT FROM p_row.location_id::text THEN RETURN false; END IF;
  op := p_row.request->>'operation';
  IF op='create' THEN
    RETURN p_row.before_snapshot IS NULL
      AND p_row.after_snapshot->>'code' = p_row.request->>'code'
      AND p_row.after_snapshot->>'name' = p_row.request->>'name'
      AND p_row.after_snapshot->>'version' = '1'
      AND p_row.after_snapshot->'is_active' = 'true'::jsonb
      AND p_row.after_snapshot->'created_at' = to_jsonb(p_row.recorded_at)
      AND p_row.after_snapshot->'updated_at' = to_jsonb(p_row.recorded_at);
  END IF;
  IF NOT public.store_stock_location_snapshot_valid_v1(p_row.before_snapshot)
     OR p_row.before_snapshot IS DISTINCT FROM p_row.request->'expected'
     OR p_row.before_snapshot->>'id' IS DISTINCT FROM p_row.location_id::text
     OR p_row.request->>'location_id' IS DISTINCT FROM p_row.location_id::text THEN RETURN false; END IF;
  previous_version := (p_row.before_snapshot->>'version')::bigint;
  IF previous_version=9223372036854775807 THEN RETURN false; END IF;
  expected_after := p_row.before_snapshot ||
    jsonb_build_object('version',(previous_version+1)::text,'updated_at',p_row.recorded_at);
  CASE op
    WHEN 'edit' THEN
      IF p_row.before_snapshot->>'name' = p_row.request->>'name' THEN RETURN false; END IF;
      expected_after := expected_after || jsonb_build_object('name',p_row.request->>'name');
    WHEN 'deactivate' THEN
      IF p_row.before_snapshot->'is_active' IS DISTINCT FROM 'true'::jsonb THEN RETURN false; END IF;
      expected_after := expected_after || jsonb_build_object('is_active',false);
    WHEN 'reactivate' THEN
      IF p_row.before_snapshot->'is_active' IS DISTINCT FROM 'false'::jsonb THEN RETURN false; END IF;
      expected_after := expected_after || jsonb_build_object('is_active',true);
    ELSE RETURN false;
  END CASE;
  RETURN p_row.after_snapshot = expected_after;
END
$fn$;

CREATE FUNCTION public.store_stock_location_result_v1(
  p_row public.store_stock_location_operations,p_already_applied boolean
) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' SET timezone='UTC' AS $fn$
  SELECT jsonb_build_object('schema_version',1,'changed',NOT p_already_applied,
    'already_applied',p_already_applied,'receipt',jsonb_build_object(
      'receipt_id',p_row.receipt_id,'actor_id',p_row.actor_id,'operation_key',p_row.operation_key,
      'location_id',p_row.location_id,'request',p_row.request,'before',p_row.before_snapshot,
      'after',p_row.after_snapshot,'recorded_at',p_row.recorded_at));
$fn$;

CREATE FUNCTION public.store_list_stock_locations_v1(
  p_actor uuid,p_include_inactive boolean DEFAULT false,p_after_id uuid DEFAULT NULL,p_limit integer DEFAULT 50
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $fn$
DECLARE result jsonb;
BEGIN
  IF NOT public.store_stock_location_staff_v1(p_actor) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_include_inactive IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'STOCK_LOCATION_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  WITH candidates AS MATERIALIZED (
    SELECT l.id,public.store_stock_location_row_v1(l) AS location
    FROM public.store_stock_locations l
    WHERE (p_include_inactive OR l.is_active) AND (p_after_id IS NULL OR l.id>p_after_id)
    ORDER BY l.id LIMIT p_limit+1
  ), returned AS (
    SELECT * FROM candidates ORDER BY id LIMIT p_limit
  )
  SELECT jsonb_build_object('schema_version',1,'coverage','location_directory_only',
    'items',(SELECT coalesce(jsonb_agg(location ORDER BY id),'[]'::jsonb) FROM returned),
    'complete',(SELECT count(*) FROM candidates)<=p_limit,
    'next_cursor',CASE WHEN (SELECT count(*) FROM candidates)>p_limit
      THEN (SELECT id FROM returned ORDER BY id DESC LIMIT 1) ELSE NULL END)
    INTO result;
  RETURN result;
END
$fn$;

CREATE FUNCTION public.store_stock_location_snapshot_v1(
  p_actor uuid,p_location_id uuid DEFAULT NULL,p_code text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $fn$
DECLARE row_value public.store_stock_locations%ROWTYPE;
BEGIN
  IF NOT public.store_stock_location_staff_v1(p_actor) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF (p_location_id IS NULL)=(p_code IS NULL)
     OR (p_code IS NOT NULL AND p_code COLLATE pg_catalog."C" !~ '^[a-z0-9][a-z0-9_-]{0,31}$') THEN
    RAISE EXCEPTION 'STOCK_LOCATION_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  SELECT * INTO row_value FROM public.store_stock_locations
    WHERE (p_location_id IS NOT NULL AND id=p_location_id) OR (p_code IS NOT NULL AND code=p_code);
  RETURN jsonb_build_object('schema_version',1,'location',
    CASE WHEN FOUND THEN public.store_stock_location_row_v1(row_value) ELSE NULL END);
END
$fn$;

CREATE FUNCTION public.store_confirm_stock_location_v1(p_actor uuid,p_request jsonb,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path='' SET timezone='UTC' SET lock_timeout='5s' AS $fn$
DECLARE
  op text; row_value public.store_stock_locations%ROWTYPE;
  receipt public.store_stock_location_operations%ROWTYPE;
  before_value jsonb; after_value jsonb; operation_time timestamptz; constraint_name text;
BEGIN
  IF NOT public.store_stock_location_staff_v1(p_actor) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_key IS NULL OR p_key COLLATE pg_catalog."C" !~ '^[0-9a-f]{64}$'
     OR NOT public.store_stock_location_request_valid_v1(p_request) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ilwir.stock-location.v1:'||p_key,0));
  -- Existing qualifying rows must actually be locked. A later inserted role
  -- cannot supply authority when this statement found no qualifying row.
  PERFORM 1 FROM public.user_roles
    WHERE user_id=p_actor AND role IN ('admin'::public.app_role,'super_admin'::public.app_role,'store_manager'::public.app_role)
    ORDER BY id FOR SHARE NOWAIT;
  IF NOT FOUND OR NOT public.store_stock_location_staff_v1(p_actor) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  SELECT * INTO receipt FROM public.store_stock_location_operations WHERE operation_key=p_key;
  IF FOUND THEN
    IF receipt.actor_id IS DISTINCT FROM p_actor OR receipt.request IS DISTINCT FROM p_request THEN
      RAISE EXCEPTION 'STOCK_LOCATION_IDEMPOTENCY_CONFLICT' USING ERRCODE='22023';
    END IF;
    IF NOT public.store_stock_location_receipt_valid_v1(receipt) THEN
      RAISE EXCEPTION 'STOCK_LOCATION_CORRUPT_RECEIPT';
    END IF;
    RETURN public.store_stock_location_result_v1(receipt,true);
  END IF;
  op := p_request->>'operation';
  IF op='create' THEN
    operation_time := clock_timestamp();
    BEGIN
      INSERT INTO public.store_stock_locations(code,name,is_active,version,created_at,updated_at)
      VALUES(p_request->>'code',p_request->>'name',true,1,operation_time,operation_time)
      RETURNING * INTO row_value;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS constraint_name=CONSTRAINT_NAME;
      IF constraint_name='store_stock_locations_code_key' THEN
        RAISE EXCEPTION 'STOCK_LOCATION_CODE_EXISTS' USING ERRCODE='23505';
      END IF;
      RAISE;
    END;
    before_value := NULL;
  ELSE
    SELECT * INTO row_value FROM public.store_stock_locations
      WHERE id=(p_request->>'location_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'STOCK_LOCATION_NOT_FOUND' USING ERRCODE='P0002'; END IF;
    before_value := public.store_stock_location_row_v1(row_value);
    IF before_value IS DISTINCT FROM p_request->'expected' THEN
      RAISE EXCEPTION 'STOCK_LOCATION_STALE_PREVIEW' USING ERRCODE='40001';
    END IF;
    IF (op='edit' AND row_value.name=p_request->>'name')
       OR (op='deactivate' AND NOT row_value.is_active)
       OR (op='reactivate' AND row_value.is_active) THEN
      RAISE EXCEPTION 'STOCK_LOCATION_UNCHANGED' USING ERRCODE='22023';
    END IF;
    IF row_value.version=9223372036854775807 THEN
      RAISE EXCEPTION 'STOCK_LOCATION_VERSION_EXHAUSTED' USING ERRCODE='22003';
    END IF;
    operation_time := clock_timestamp();
    UPDATE public.store_stock_locations
    SET name=CASE WHEN op='edit' THEN p_request->>'name' ELSE name END,
        is_active=CASE WHEN op='deactivate' THEN false WHEN op='reactivate' THEN true ELSE is_active END,
        version=version+1,updated_at=operation_time
    WHERE id=row_value.id RETURNING * INTO row_value;
  END IF;
  after_value := public.store_stock_location_row_v1(row_value);
  INSERT INTO public.store_stock_location_operations(
    operation_key,actor_id,location_id,request,before_snapshot,after_snapshot,recorded_at)
  VALUES(p_key,p_actor,row_value.id,p_request,before_value,after_value,operation_time)
  RETURNING * INTO receipt;
  IF NOT public.store_stock_location_receipt_valid_v1(receipt) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_CORRUPT_RECEIPT';
  END IF;
  RETURN public.store_stock_location_result_v1(receipt,false);
EXCEPTION WHEN lock_not_available THEN
  RAISE EXCEPTION 'STOCK_LOCATION_BUSY' USING ERRCODE='55P03';
END
$fn$;

-- A trusted migration owner owns all functions; neither API roles nor the
-- service credential can replace them or access the private tables directly.
ALTER FUNCTION public.store_stock_location_name_valid_v1(text) OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_snapshot_valid_v1(jsonb) OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_request_valid_v1(jsonb) OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_receipt_immutable_v1() OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_identity_v1() OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_row_v1(public.store_stock_locations) OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_staff_v1(uuid) OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_receipt_valid_v1(public.store_stock_location_operations) OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_result_v1(public.store_stock_location_operations,boolean) OWNER TO postgres;
ALTER FUNCTION public.store_list_stock_locations_v1(uuid,boolean,uuid,integer) OWNER TO postgres;
ALTER FUNCTION public.store_stock_location_snapshot_v1(uuid,uuid,text) OWNER TO postgres;
ALTER FUNCTION public.store_confirm_stock_location_v1(uuid,jsonb,text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.store_stock_location_name_valid_v1(text),
  public.store_stock_location_snapshot_valid_v1(jsonb),
  public.store_stock_location_request_valid_v1(jsonb),
  public.store_stock_location_receipt_immutable_v1(),
  public.store_stock_location_identity_v1(),
  public.store_stock_location_row_v1(public.store_stock_locations),
  public.store_stock_location_staff_v1(uuid),
  public.store_stock_location_receipt_valid_v1(public.store_stock_location_operations),
  public.store_stock_location_result_v1(public.store_stock_location_operations,boolean),
  public.store_list_stock_locations_v1(uuid,boolean,uuid,integer),
  public.store_stock_location_snapshot_v1(uuid,uuid,text),
  public.store_confirm_stock_location_v1(uuid,jsonb,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.store_list_stock_locations_v1(uuid,boolean,uuid,integer),
  public.store_stock_location_snapshot_v1(uuid,uuid,text),
  public.store_confirm_stock_location_v1(uuid,jsonb,text)
  TO service_role;
-- Expired confirmation tokens can recover a committed receipt but cannot mutate.
CREATE FUNCTION public.store_recover_stock_location_receipt_v1(p_actor uuid,p_request jsonb,p_key text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path='' SET timezone='UTC' AS $fn$
DECLARE receipt public.store_stock_location_operations%ROWTYPE;
BEGIN
  IF NOT public.store_stock_location_staff_v1(p_actor) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_key IS NULL OR p_key COLLATE pg_catalog."C" !~ '^[0-9a-f]{64}$'
     OR NOT public.store_stock_location_request_valid_v1(p_request) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_INVALID_INPUT' USING ERRCODE='22023';
  END IF;
  SELECT * INTO receipt FROM public.store_stock_location_operations WHERE operation_key=p_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF receipt.actor_id IS DISTINCT FROM p_actor OR receipt.request IS DISTINCT FROM p_request THEN
    RAISE EXCEPTION 'STOCK_LOCATION_IDEMPOTENCY_CONFLICT' USING ERRCODE='22023';
  END IF;
  IF NOT public.store_stock_location_receipt_valid_v1(receipt) THEN
    RAISE EXCEPTION 'STOCK_LOCATION_CORRUPT_RECEIPT';
  END IF;
  RETURN public.store_stock_location_result_v1(receipt,true);
END
$fn$;
ALTER FUNCTION public.store_recover_stock_location_receipt_v1(uuid,jsonb,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.store_recover_stock_location_receipt_v1(uuid,jsonb,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.store_recover_stock_location_receipt_v1(uuid,jsonb,text) TO service_role;
COMMIT;
