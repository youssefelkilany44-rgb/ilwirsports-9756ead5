#!/usr/bin/env bash
# Ephemeral local-socket PostgreSQL acceptance for the D04 metadata foundation.
set -Eeuo pipefail
export LC_ALL=C
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
socket="${ILWIR_STOCK_LOCATION_PG_SOCKET:-/var/run/postgresql}"
source_root="${ILWIR_STOCK_LOCATION_SOURCE_ROOT:?Set the actual source checkout path explicitly}"
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
candidate="${ILWIR_STOCK_LOCATION_SQL:-$script_dir/../docs/agentic/omnicommerce/stock-location-directory-candidate.sql}"
role_migration="$source_root/supabase/migrations/20261017090000_has_role_admin_superset.sql"
[[ "$socket" = /* && -d "$socket" ]] || { echo 'A local Unix socket directory is required.' >&2; exit 2; }
[[ -r "$candidate" && -r "$role_migration" ]] || { echo 'Candidate or actual role helper migration missing.' >&2; exit 2; }
for binary in psql createdb dropdb python3 sha256sum; do command -v "$binary" >/dev/null || exit 2; done
db="ilwir_location_qa_$(date +%s)_$RANDOM"
tmp="$(mktemp -d)"
db_created=false
pids=()
checks=0
cleanup() {
  local pid
  for pid in $(jobs -pr); do kill "$pid" 2>/dev/null || true; done
  for pid in "${pids[@]}"; do wait "$pid" 2>/dev/null || true; done
  if [[ "$db_created" = true ]]; then
    PGCONNECT_TIMEOUT=3 PGOPTIONS='-c statement_timeout=10000 -c lock_timeout=5000' \
      dropdb --host="$socket" --username=postgres --if-exists --force "$db" >/dev/null 2>&1 || true
  fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
psqlq() { PGCONNECT_TIMEOUT=3 PGOPTIONS='-c statement_timeout=15000 -c lock_timeout=8000 -c timezone=UTC' psql -X -qAt --host="$socket" --username=postgres --dbname="$db" -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
sql() { psqlq <<<"$1"; }
fail() { echo "FAIL $*" >&2; exit 1; }
pass() { checks=$((checks+1)); echo "PASS $checks $*"; }
assert_eq() { [[ "$1" = "$2" ]] || fail "$3 (expected $2; got $1)"; }
assert_json_eq() {
  python3 - "$1" "$2" "$3" <<'PY'
import json,sys
assert json.loads(sys.argv[1])==json.loads(sys.argv[2]),sys.argv[3]
PY
}
check_sql() { [[ "$(sql "SELECT ($1);")" = t ]] || fail "$2"; }

[[ "$(PGCONNECT_TIMEOUT=3 PGOPTIONS='-c statement_timeout=10000' psql -X -qAt --host="$socket" --username=postgres --dbname=postgres -v ON_ERROR_STOP=1 \
  -c "SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND NOT rolsuper;")" = 3 ]] \
  || fail 'Native QA requires existing non-superuser anon/authenticated/service_role roles.'
PGCONNECT_TIMEOUT=3 PGOPTIONS='-c statement_timeout=15000 -c lock_timeout=8000' \
  createdb --host="$socket" --username=postgres --template=template0 --encoding=UTF8 "$db"
db_created=true
echo "DATABASE $db (local socket; disposable)"
psqlq -c 'SELECT version();'
sha256sum "$candidate" "$role_migration" "${BASH_SOURCE[0]}"

psqlq >/dev/null <<'SQL'
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.role',true),'')
$$;
GRANT USAGE ON SCHEMA auth,public TO anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION auth.uid(),auth.role() TO anon,authenticated,service_role;
CREATE TYPE public.app_role AS ENUM ('player','host','moderator','admin','super_admin','store_manager','tournament_manager');
-- Relevant existing identity/role shape, including the actual PK and unique grant.
CREATE TABLE public.user_roles(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE(user_id,role)
);
CREATE TABLE public.products(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title text NOT NULL,
  product_kind text NOT NULL DEFAULT 'physical',inventory_policy text DEFAULT 'finite'
);
CREATE TABLE public.product_variants(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id),
  stock integer NOT NULL DEFAULT 0,reserved integer NOT NULL DEFAULT 0
);
CREATE TABLE public.orders(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,
  status text NOT NULL DEFAULT 'pending',reservation_released boolean NOT NULL DEFAULT false,
  reservation_expires_at timestamptz,commerce_quote jsonb
);
CREATE TABLE public.order_items(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id),quantity integer NOT NULL CHECK(quantity>0)
);
CREATE TABLE public.store_audit_log(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid,action text NOT NULL,
  entity text NOT NULL,entity_id uuid,before jsonb,after jsonb,
  idempotency_key text UNIQUE,created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.products,public.product_variants,public.orders,public.order_items,public.store_audit_log TO service_role;
SQL

if psqlq -f "$candidate" >"$tmp/prerequisite.out" 2>&1; then fail 'Missing helper was accepted'; fi
grep -Fq 'STOCK_LOCATION_PREREQUISITE_MISSING' "$tmp/prerequisite.out" || { cat "$tmp/prerequisite.out"; fail 'Wrong prerequisite refusal'; }
check_sql "to_regclass('public.store_stock_locations') IS NULL AND to_regclass('public.store_stock_location_operations') IS NULL" 'Failed migration left private tables'
pass 'missing actual role helper refuses the migration atomically'

# Load the actual reviewed helper, not a test imitation.
psqlq -f "$role_migration" >/dev/null
role_definition="$(sql "SELECT md5(pg_get_functiondef('public.has_role(uuid,public.app_role)'::regprocedure));")"
psqlq >/dev/null <<'SQL'
ALTER TABLE public.store_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY legacy_audit_read ON public.store_audit_log FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE POLICY legacy_audit_insert ON public.store_audit_log FOR INSERT TO authenticated WITH CHECK(public.has_role(auth.uid(),'admin'));
GRANT SELECT,INSERT ON public.store_audit_log TO authenticated;
CREATE SCHEMA qa;
REVOKE ALL ON SCHEMA qa FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE qa.actors(label text PRIMARY KEY,id uuid NOT NULL UNIQUE);
INSERT INTO qa.actors SELECT label,gen_random_uuid()
  FROM unnest(ARRAY['admin','super_admin','store_manager','customer','host','revocable','key_wait']) label;
INSERT INTO auth.users SELECT id FROM qa.actors;
INSERT INTO public.user_roles(user_id,role)
  SELECT id,CASE WHEN label IN ('revocable','key_wait') THEN 'store_manager' ELSE label END::public.app_role
  FROM qa.actors WHERE label<>'customer';
INSERT INTO public.user_roles(user_id,role) SELECT id,'player' FROM qa.actors WHERE label='customer';
INSERT INTO public.products(title) VALUES ('QA untouched global stock');
INSERT INTO public.product_variants(product_id,stock,reserved) SELECT id,19,4 FROM public.products;
INSERT INTO public.orders(user_id,reservation_expires_at,commerce_quote)
  SELECT id,now()+interval '20 minutes','{"fixture":"existing global order"}'::jsonb FROM qa.actors WHERE label='customer';
INSERT INTO public.order_items(order_id,variant_id,quantity) SELECT o.id,v.id,2 FROM public.orders o CROSS JOIN public.product_variants v;
INSERT INTO public.store_audit_log(action,entity,before,after,idempotency_key)
  VALUES('legacy.fixture','product_variants','{"stock":18}','{"stock":19}','legacy-fixture-key');
SQL
admin="$(sql "SELECT id FROM qa.actors WHERE label='admin';")"
super_admin="$(sql "SELECT id FROM qa.actors WHERE label='super_admin';")"
manager="$(sql "SELECT id FROM qa.actors WHERE label='store_manager';")"
customer="$(sql "SELECT id FROM qa.actors WHERE label='customer';")"
host="$(sql "SELECT id FROM qa.actors WHERE label='host';")"
revocable="$(sql "SELECT id FROM qa.actors WHERE label='revocable';")"
key_wait_actor="$(sql "SELECT id FROM qa.actors WHERE label='key_wait';")"
cat >"$tmp/global-state.sql" <<'SQL'
SELECT md5(jsonb_build_object(
 'products',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.products t),
 'variants',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.product_variants t),
 'orders',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.orders t),
 'items',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.order_items t),
 'legacy_audit',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.store_audit_log t),
 'has_role',pg_get_functiondef('public.has_role(uuid,public.app_role)'::regprocedure)
)::text);
SQL
cat >"$tmp/private-state.sql" <<'SQL'
SELECT md5(jsonb_build_object(
 'locations',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.store_stock_locations t),
 'operations',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY receipt_id),'[]') FROM public.store_stock_location_operations t)
)::text);
SQL
global_state() { psqlq -f "$tmp/global-state.sql"; }
private_state() { psqlq -f "$tmp/private-state.sql"; }
private_projection() {
  sql "SELECT jsonb_build_object(
    'locations',(SELECT coalesce(jsonb_agg(public.store_stock_location_row_v1(t) ORDER BY id),'[]') FROM public.store_stock_locations t),
    'receipts',(SELECT coalesce(jsonb_agg(public.store_stock_location_result_v1(t,false)->'receipt' ORDER BY receipt_id),'[]') FROM public.store_stock_location_operations t)
  );"
}
global_before="$(global_state)"
psqlq -f "$candidate" >/dev/null
assert_eq "$(global_state)" "$global_before" 'Migration changed global stock/order/audit/helper state'
assert_eq "$(sql "SELECT md5(pg_get_functiondef('public.has_role(uuid,public.app_role)'::regprocedure));")" "$role_definition" 'Existing role helper definition changed'
key() { sql "SELECT md5(gen_random_uuid()::text)||md5(gen_random_uuid()::text);"; }
uid() { sql 'SELECT gen_random_uuid();'; }
count_locations() { sql 'SELECT count(*) FROM public.store_stock_locations;'; }
count_receipts() { sql 'SELECT count(*) FROM public.store_stock_location_operations;'; }
jget() {
  python3 - "$1" "$2" <<'PY'
import json,sys
v=json.loads(sys.argv[1])
for k in sys.argv[2].split('.'):
    v=v[int(k)] if isinstance(v,list) else v[k]
print(json.dumps(v,ensure_ascii=False,separators=(',',':')) if isinstance(v,(dict,list,bool)) or v is None else v)
PY
}
create_request() {
  python3 - "$1" "$2" <<'PY'
import json,sys
print(json.dumps(dict(operation="create",code=sys.argv[1],name=sys.argv[2],expected=None),ensure_ascii=False,separators=(',',':')))
PY
}
change_request() {
  python3 - "$1" "$2" "${3-}" <<'PY'
import json,sys
expected=json.loads(sys.argv[2])
r=dict(operation=sys.argv[1],location_id=expected["id"],expected=expected)
if r["operation"]=="edit": r["name"]=sys.argv[3]
print(json.dumps(r,ensure_ascii=False,separators=(',',':')))
PY
}
patch_request() {
  python3 - "$1" "$2" "$3" <<'PY'
import json,sys
v=json.loads(sys.argv[1]); parts=sys.argv[2].split('.'); target=v
for k in parts[:-1]: target=target[k]
target[parts[-1]]=json.loads(sys.argv[3])
print(json.dumps(v,ensure_ascii=False,separators=(',',':')))
PY
}
confirm() {
  psqlq -v actor="$1" -v request="$2" -v key="$3" <<'SQL'
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL "request.jwt.claim.role"='service_role';
SELECT public.store_confirm_stock_location_v1(:'actor'::uuid,:'request'::jsonb,:'key');
COMMIT;
SQL
}
read_list() {
  psqlq -v actor="$1" -v inactive="${2:-false}" -v cursor="${3:-}" -v limit="${4:-50}" <<'SQL'
BEGIN READ ONLY;
SET LOCAL ROLE service_role;
SET LOCAL "request.jwt.claim.role"='service_role';
SELECT public.store_list_stock_locations_v1(:'actor'::uuid,:'inactive'::boolean,nullif(:'cursor','')::uuid,:'limit'::integer);
COMMIT;
SQL
}
snapshot() {
  psqlq -v actor="$1" -v id="${2:-}" -v code="${3:-}" <<'SQL'
BEGIN READ ONLY;
SET LOCAL ROLE service_role;
SET LOCAL "request.jwt.claim.role"='service_role';
SELECT public.store_stock_location_snapshot_v1(:'actor'::uuid,nullif(:'id','')::uuid,nullif(:'code',''))->'location';
COMMIT;
SQL
}
role_query() {
  local role="$1" claim="$2" actor="$3" query="$4"
  psqlq -v sql_role="$role" -v claim="$claim" -v actor="$actor" -v query="$query" <<'SQL'
BEGIN;
SET LOCAL ROLE :"sql_role";
SET LOCAL "request.jwt.claim.role"=:'claim';
SET LOCAL "request.jwt.claim.sub"=:'actor';
:query
COMMIT;
SQL
}
expect_failure() {
  local label="$1" expected="$2" before after expected_state=
  shift 2
  before="$(private_state):$(global_state)"
  if "$@" >"$tmp/denied.out" 2>&1; then cat "$tmp/denied.out"; fail "$label unexpectedly succeeded"; fi
  grep -Fq "$expected" "$tmp/denied.out" || { cat "$tmp/denied.out"; fail "$label returned the wrong error"; }
  case "$expected" in
    STOCK_LOCATION_FORBIDDEN|STOCK_LOCATION_RECEIPT_IMMUTABLE|STOCK_LOCATION_IDENTITY_OR_VERSION_IMMUTABLE) expected_state=42501 ;;
    STOCK_LOCATION_INVALID_INPUT|STOCK_LOCATION_UNCHANGED|STOCK_LOCATION_IDEMPOTENCY_CONFLICT) expected_state=22023 ;;
    STOCK_LOCATION_NOT_FOUND) expected_state=P0002 ;;
    STOCK_LOCATION_CODE_EXISTS) expected_state=23505 ;;
    STOCK_LOCATION_STALE_PREVIEW) expected_state=40001 ;;
    STOCK_LOCATION_VERSION_EXHAUSTED) expected_state=22003 ;;
    STOCK_LOCATION_BUSY) expected_state=55P03 ;;
    STOCK_LOCATION_CORRUPT_RECEIPT|QA_RECEIPT_FAILURE) expected_state=P0001 ;;
  esac
  if [[ -n "$expected_state" ]]; then
    grep -Eq "ERROR:[[:space:]]+$expected_state:[[:space:]]+$expected[[:space:]]*$" "$tmp/denied.out" \
      || { cat "$tmp/denied.out"; fail "$label returned the wrong exact message/SQLSTATE pair"; }
  fi
  after="$(private_state):$(global_state)"
  assert_eq "$after" "$before" "$label changed data/receipts"
}
expect_fresh() {
  local result="$1" actor="$2" request="$3" operation_key="$4"
  python3 - "$result" "$actor" "$request" "$operation_key" <<'PY'
import json,sys
r=json.loads(sys.argv[1]); actor=sys.argv[2]; request=json.loads(sys.argv[3]); key=sys.argv[4]
assert r["schema_version"]==1 and r["changed"] is True and r["already_applied"] is False
v=r["receipt"]; assert v["actor_id"]==actor and v["request"]==request and v["operation_key"]==key
assert v["location_id"]==v["after"]["id"] and v["recorded_at"]==v["after"]["updated_at"]
if request["operation"]=="create":
    assert v["before"] is None and v["after"]["version"]=="1" and v["after"]["is_active"] is True
    assert v["after"]["code"]==request["code"] and v["after"]["name"]==request["name"]
    assert v["after"]["created_at"]==v["recorded_at"]
else:
    before=request["expected"]; after=v["after"]
    assert v["before"]==before and v["location_id"]==request["location_id"]
    assert int(after["version"])==int(before["version"])+1
    assert after["code"]==before["code"] and after["created_at"]==before["created_at"]
    if request["operation"]=="edit":
        assert after["name"]==request["name"] and after["is_active"]==before["is_active"]
    else:
        assert after["name"]==before["name"] and after["is_active"]==(request["operation"]=="reactivate")
PY
}
expect_replay() {
  python3 - "$1" "$2" <<'PY'
import json,sys
original,replay=map(json.loads,sys.argv[1:])
assert replay["schema_version"]==1 and replay["changed"] is False and replay["already_applied"] is True
assert replay["receipt"]==original["receipt"]
PY
}

# Deterministic controller gate: first backend holds operation locks while
# waiting on a controller-owned advisory lock. Observe the specific second
# backend lock wait before releasing it. Polling intervals are not barriers.
barrier_sequence=0
gate_fd=
gate_pid=
gate_sql_key=
wait_query() {
  local query="$1" label="$2" deadline=$((SECONDS+8))
  while ((SECONDS<deadline)); do
    if [[ "$(sql "$query")" = t ]]; then return 0; fi
    sleep 0.02
  done
  fail "$label was not observed before deadline"
}
gate_open() {
  barrier_sequence=$((barrier_sequence+1))
  gate_sql_key="$(sql "SELECT hashtextextended('$db:gate:$barrier_sequence',0);")"
  mkfifo "$tmp/gate-$barrier_sequence.in"
  exec {gate_fd}<>"$tmp/gate-$barrier_sequence.in"
  PGAPPNAME="${db}_gate_$barrier_sequence" psqlq <"$tmp/gate-$barrier_sequence.in" >"$tmp/gate-$barrier_sequence.out" 2>&1 &
  gate_pid=$!; pids+=("$gate_pid")
  printf "SET statement_timeout='12s'; SET idle_in_transaction_session_timeout='15s'; BEGIN; SELECT pg_advisory_lock(%s);\n" "$gate_sql_key" >&"$gate_fd"
  wait_query "SELECT EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_locks l ON l.pid=a.pid WHERE a.datname='$db' AND a.application_name='${db}_gate_$barrier_sequence' AND l.locktype='advisory' AND l.granted);" 'controller barrier lock'
}
gate_release() {
  printf "SELECT pg_advisory_unlock(%s); COMMIT;\n\\\\q\n" "$gate_sql_key" >&"$gate_fd"
  exec {gate_fd}>&-
  wait "$gate_pid" || { cat "$tmp/gate-$barrier_sequence.out"; fail 'barrier controller failed'; }
}
start_first() {
  local actor="$1" request="$2" operation_key="$3" completion="$4"
  PGAPPNAME="${db}_first_$barrier_sequence" psqlq -v actor="$actor" -v request="$request" -v key="$operation_key" \
    -v gate="$gate_sql_key" -v completion="$completion" >"$tmp/first.out" 2>&1 <<'SQL' &
SET statement_timeout='12s';
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL "request.jwt.claim.role"='service_role';
SELECT public.store_confirm_stock_location_v1(:'actor'::uuid,:'request'::jsonb,:'key');
SELECT pg_advisory_xact_lock(:'gate'::bigint);
:completion;
SQL
  first_pid=$!; pids+=("$first_pid")
  wait_query "SELECT EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_stat_activity g ON g.pid=ANY(pg_blocking_pids(a.pid)) WHERE a.datname='$db' AND a.application_name='${db}_first_$barrier_sequence' AND a.wait_event_type='Lock' AND g.application_name='${db}_gate_$barrier_sequence');" 'first operation reached barrier after its write'
}
race_confirm() {
  local label="$1" actor1="$2" req1="$3" key1="$4" completion="$5" actor2="$6" req2="$7" key2="$8" expected="$9"
  local before_locations before_receipts before_global second_pid second_code winner
  before_locations="$(count_locations)"; before_receipts="$(count_receipts)"
  before_global="$(global_state)"
  private_projection >"$tmp/race-before.json"
  gate_open
  start_first "$actor1" "$req1" "$key1" "$completion"
  PGAPPNAME="${db}_second_$barrier_sequence" confirm "$actor2" "$req2" "$key2" >"$tmp/second.out" 2>&1 &
  second_pid=$!; pids+=("$second_pid")
  wait_query "SELECT EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_stat_activity b ON b.pid=ANY(pg_blocking_pids(a.pid)) WHERE a.datname='$db' AND a.application_name='${db}_second_$barrier_sequence' AND a.wait_event_type='Lock' AND b.application_name='${db}_first_$barrier_sequence');" "$label competing lock wait"
  gate_release
  wait "$first_pid" || { cat "$tmp/first.out"; fail "$label first backend"; }
  if wait "$second_pid"; then second_code=0; else second_code=$?; fi
  if [[ "$expected" = success ]]; then
    [[ "$second_code" = 0 ]] || { cat "$tmp/second.out"; fail "$label second backend"; }
  else
    [[ "$second_code" != 0 ]] && grep -Fq "$expected" "$tmp/second.out" || { cat "$tmp/second.out"; fail "$label expected refusal"; }
  fi
  if [[ "$completion" = COMMIT ]]; then
    winner="$(first_json "$tmp/first.out")"
    expect_fresh "$winner" "$actor1" "$req1" "$key1"
  else
    winner="$(first_json "$tmp/second.out")"
    expect_fresh "$winner" "$actor2" "$req2" "$key2"
  fi
  private_projection >"$tmp/race-after.json"
  python3 - "$tmp/race-before.json" "$tmp/race-after.json" "$winner" <<'PY'
import json,sys
before=json.load(open(sys.argv[1],encoding="utf-8"))
after=json.load(open(sys.argv[2],encoding="utf-8"))
receipt=json.loads(sys.argv[3])["receipt"]
locations={x["id"]:x for x in before["locations"]}
receipts={x["receipt_id"]:x for x in before["receipts"]}
assert receipt["receipt_id"] not in receipts
if receipt["request"]["operation"]=="create":
    assert receipt["location_id"] not in locations
else:
    assert locations[receipt["location_id"]]==receipt["before"]
locations[receipt["location_id"]]=receipt["after"]
receipts[receipt["receipt_id"]]=receipt
assert sorted(locations.values(),key=lambda x:x["id"])==after["locations"]
assert sorted(receipts.values(),key=lambda x:x["receipt_id"])==after["receipts"]
PY
  assert_eq "$(global_state)" "$before_global" "$label changed global state"
  race_before_locations="$before_locations"; race_before_receipts="$before_receipts"
}
first_json() {
  python3 - "$1" <<'PY'
import json,sys
for line in open(sys.argv[1],encoding="utf-8"):
    if line.startswith("{"):
        v=json.loads(line)
        if "receipt" in v:
            print(json.dumps(v,ensure_ascii=False,separators=(',',':'))); break
else: raise SystemExit("No operation receipt in backend output")
PY
}
# Native contract/ACL checks: actual catalog privileges, not source regex claims.
check_sql "(SELECT bool_and(relrowsecurity AND pg_get_userbyid(relowner)='postgres') FROM pg_class WHERE oid IN ('public.store_stock_locations'::regclass,'public.store_stock_location_operations'::regclass))" 'Private table owner/RLS contract'
check_sql "NOT EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_class c WHERE r.rolname IN ('anon','authenticated','service_role') AND c.oid IN ('public.store_stock_locations'::regclass,'public.store_stock_location_operations'::regclass) AND (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(r.oid,c.oid,a.attnum,'SELECT,INSERT,UPDATE,REFERENCES'))))" 'Direct private table/column privilege leaked'
check_sql "NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (p.proname LIKE 'store_stock_location_%' OR p.proname IN ('store_list_stock_locations_v1','store_confirm_stock_location_v1')) AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR (has_function_privilege('service_role',p.oid,'EXECUTE') IS DISTINCT FROM (p.proname IN ('store_list_stock_locations_v1','store_stock_location_snapshot_v1','store_confirm_stock_location_v1')))))" 'RPC/helper grant boundary'
check_sql "(SELECT count(*)=3 AND bool_and(p.prosecdef AND pg_get_userbyid(p.proowner)='postgres' AND EXISTS(SELECT 1 FROM pg_options_to_table(p.proconfig) o WHERE o.option_name='search_path' AND o.option_value IN ('','\"\"'))) FROM pg_proc p WHERE p.oid IN ('public.store_list_stock_locations_v1(uuid,boolean,uuid,integer)'::regprocedure,'public.store_stock_location_snapshot_v1(uuid,uuid,text)'::regprocedure,'public.store_confirm_stock_location_v1(uuid,jsonb,text)'::regprocedure))" 'RPC owner/search_path boundary'
pass 'both private tables and every helper deny direct API/service access; only three definer RPCs granted'

before="$(private_state)"
empty="$(read_list "$admin")"
python3 - "$empty" <<'PY'
import json,sys
assert json.loads(sys.argv[1])==dict(schema_version=1,coverage="location_directory_only",items=[],next_cursor=None,complete=True)
PY
assert_eq "$(snapshot "$admin" "" qa_absent)" null 'Missing code must be verified null'
assert_eq "$(private_state)" "$before" 'Read-only RPCs mutated private state'
for actor in "$customer" "$host"; do
  expect_failure 'nonstaff list' STOCK_LOCATION_FORBIDDEN read_list "$actor"
  expect_failure 'nonstaff snapshot' STOCK_LOCATION_FORBIDDEN snapshot "$actor" "" qa_absent
  expect_failure 'nonstaff mutation' STOCK_LOCATION_FORBIDDEN confirm "$actor" "$(create_request qa_forbidden Denied)" "$(key)"
done
expect_failure 'null actor' STOCK_LOCATION_FORBIDDEN role_query service_role service_role "$admin" \
  "SELECT public.store_list_stock_locations_v1(NULL);"
for role in anon authenticated; do
  expect_failure "$role read RPC" 'permission denied for function' role_query "$role" "$role" "$admin" \
    "SELECT public.store_list_stock_locations_v1('$admin');"
  expect_failure "$role spoofed service claim" 'permission denied for function' role_query "$role" service_role "$admin" \
    "SELECT public.store_list_stock_locations_v1('$admin');"
done
expect_failure 'service with wrong JWT role' STOCK_LOCATION_FORBIDDEN role_query service_role authenticated "$admin" \
  "SELECT public.store_list_stock_locations_v1('$admin');"
pass 'verified empty/missing differ from forbidden; customer/host/anonymous and forged claims are refused'

before_receipts="$(count_receipts)"
for pair in "admin:$admin" "super:$super_admin" "manager:$manager"; do
  label="${pair%%:*}"; actor="${pair#*:}"
  request="$(create_request "qa_role_$label" "QA role $label")"; operation_key="$(key)"
  result="$(confirm "$actor" "$request" "$operation_key")"
  expect_fresh "$result" "$actor" "$request" "$operation_key"
  id="$(jget "$result" receipt.location_id)"
  assert_json_eq "$(snapshot "$actor" "$id")" "$(jget "$result" receipt.after)" 'Current snapshot must equal created row'
  if [[ "$label" = admin ]]; then
    original_request="$request"; original_key="$operation_key"; original_result="$result"
    location_id="$id"; original_snapshot="$(jget "$result" receipt.after)"
  fi
done
assert_eq "$(count_receipts)" "$((before_receipts+3))" 'Allowed roles need one receipt each'
check_sql "public.has_role('$super_admin','admin'::public.app_role)" 'Real super-admin helper behavior'
pass 'admin, super admin and store manager create through the actual role helper'

before="$(private_state)"
replay="$(confirm "$admin" "$original_request" "$original_key")"
expect_replay "$original_result" "$replay"
assert_eq "$(private_state)" "$before" 'Create retry wrote another row or receipt'
assert_json_eq "$(snapshot "$admin" "" qa_role_admin)" "$original_snapshot" 'Code/ID snapshots disagree'
pass 'create retry returns original generated ID and immutable original receipt'

unicode_name="$(python3 -c 'print("\U0001f7e2"*120)')"
unicode_request="$(create_request qa_unicode "$unicode_name")"; unicode_key="$(key)"
unicode_result="$(confirm "$admin" "$unicode_request" "$unicode_key")"
expect_fresh "$unicode_result" "$admin" "$unicode_request" "$unicode_key"
check_sql "(SELECT char_length(name)=120 AND octet_length(name)=480 FROM public.store_stock_locations WHERE code='qa_unicode')" 'Unicode code point length'
python3 >"$tmp/invalid-names.jsonl" <<'PY'
import json
names=[""," leading","trailing ","\u00a0Leading","Trailing\ufeff","\u2000Edge","A\x01B","A\x7fB","A\x85B","A\u2028B","A\u2029B","\U0001f7e2"*121]
for i,name in enumerate(names):
    print(json.dumps(dict(operation="create",code="qa_bad_name_"+str(i),name=name,expected=None),ensure_ascii=True,separators=(',',':')))
PY
while IFS= read -r request; do
  expect_failure 'invalid name control/boundary/length' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$request" "$(key)"
done <"$tmp/invalid-names.jsonl"
for code in 'UPPER' ' leading' 'trailing ' '-leading' 'abcdefghijklmnopqrstuvwxyz1234567' 'café'; do
  expect_failure 'noncanonical code' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$(create_request "$code" Canonical)" "$(key)"
done
preserved_name="$(python3 -c 'print("A\u0301  shelf")')"
preserved_request="$(create_request qa_preserved "$preserved_name")"; preserved_key="$(key)"
preserved="$(confirm "$admin" "$preserved_request" "$preserved_key")"
assert_eq "$(jget "$preserved" receipt.after.name)" "$preserved_name" 'Name was silently normalized'
pass '120 astral code points accepted; invalid code/Unicode controls/boundaries rejected without normalization'

for request in \
  '{"operation":"delete","location_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","expected":null}' \
  '{"operation":"create","code":"qa_extra","name":"A","expected":null,"stock":10}' \
  '{"operation":"create","code":"qa_extra","name":"A","expected":null,"actor_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}' \
  '{"operation":"create","code":"qa_extra","name":"A","expected":null,"is_active":false}' \
  '{"operation":"create","code":"qa_missing","name":"A"}' \
  '{"operation":"create","code":"qa_expected","name":"A","expected":{}}' \
  '{"operation":"CREATE","code":"qa_case","name":"A","expected":null}'; do
  expect_failure 'strict supported request' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$request" "$(key)"
done
expect_failure 'uppercase operation key' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$(create_request qa_key A)" "$(printf 'A%.0s' {1..64})"
expect_failure 'short operation key' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$(create_request qa_key A)" abc
bad_uuid_request="$(change_request edit "$original_snapshot" Changed)"
bad_uuid_request="$(patch_request "$bad_uuid_request" location_id '"AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"')"
bad_uuid_request="$(patch_request "$bad_uuid_request" expected.id '"AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"')"
expect_failure 'uppercase JSON UUID' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$bad_uuid_request" "$(key)"
expect_failure 'both snapshot selectors' STOCK_LOCATION_INVALID_INPUT snapshot "$admin" "$location_id" qa_role_admin
expect_failure 'no snapshot selector' STOCK_LOCATION_INVALID_INPUT snapshot "$admin"
for query in \
  "SELECT public.store_list_stock_locations_v1('$admin',false,NULL,0);" \
  "SELECT public.store_list_stock_locations_v1('$admin',false,NULL,101);" \
  "SELECT public.store_list_stock_locations_v1('$admin',NULL,NULL,50);" \
  "SELECT public.store_list_stock_locations_v1('$admin',false,NULL,NULL);"; do
  expect_failure 'invalid list pagination' STOCK_LOCATION_INVALID_INPUT role_query service_role service_role "$admin" "$query"
done
pass 'strict JSON action/key/UUID/selector/pagination contract rejects extra authority fields and deletion'

edit_request="$(change_request edit "$original_snapshot" 'Renamed location')"; edit_key="$(key)"
edited="$(confirm "$admin" "$edit_request" "$edit_key")"
expect_fresh "$edited" "$admin" "$edit_request" "$edit_key"
current="$(snapshot "$admin" "$location_id")"
assert_json_eq "$current" "$(jget "$edited" receipt.after)" 'Edited current row mismatch'
expect_failure 'stale prior row' STOCK_LOCATION_STALE_PREVIEW confirm "$admin" "$(change_request edit "$original_snapshot" Another)" "$(key)"
pass 'edit increments exactly one version and stale complete snapshot refuses'

deactivate_request="$(change_request deactivate "$current")"; deactivate_key="$(key)"
deactivated="$(confirm "$admin" "$deactivate_request" "$deactivate_key")"
expect_fresh "$deactivated" "$admin" "$deactivate_request" "$deactivate_key"
inactive="$(snapshot "$admin" "$location_id")"
assert_eq "$(jget "$inactive" is_active)" false 'Inactive snapshot missing'
active_list="$(read_list "$admin")"; all_list="$(read_list "$admin" true)"
python3 - "$active_list" "$all_list" "$location_id" <<'PY'
import json,sys
active,all_rows=map(json.loads,sys.argv[1:3]); location=sys.argv[3]
assert all(x["id"]!=location for x in active["items"])
assert any(x["id"]==location and x["is_active"] is False for x in all_rows["items"])
PY
reactivate_request="$(change_request reactivate "$inactive")"; reactivate_key="$(key)"
reactivated="$(confirm "$admin" "$reactivate_request" "$reactivate_key")"
expect_fresh "$reactivated" "$admin" "$reactivate_request" "$reactivate_key"
current="$(snapshot "$admin" "$location_id")"
assert_eq "$(jget "$current" version)" 4 'Activation lifecycle revision'
pass 'deactivate/reactivate preserve identity and inactive filtering remains truthful'

unused_key="$(key)"
expect_failure 'fresh unchanged edit' STOCK_LOCATION_UNCHANGED confirm "$admin" "$(change_request edit "$current" 'Renamed location')" "$unused_key"
expect_failure 'fresh unchanged reactivate' STOCK_LOCATION_UNCHANGED confirm "$admin" "$(change_request reactivate "$current")" "$(key)"
request="$(change_request edit "$current" 'After unused key')"
result="$(confirm "$admin" "$request" "$unused_key")"; expect_fresh "$result" "$admin" "$request" "$unused_key"
current="$(snapshot "$admin" "$location_id")"
pass 'unchanged requests create no receipt and do not consume the unused key'

cas_request="$(change_request edit "$current" 'Should not apply')"
for specification in 'name|"Different before"' 'code|"other_code"' 'is_active|false' 'version|"1"' 'created_at|"2020-01-01T00:00:00+00:00"' 'updated_at|"2020-01-01T00:00:00+00:00"'; do
  field="${specification%%|*}"; value="${specification#*|}"
  request="$(patch_request "$cas_request" "expected.$field" "$value")"
  expect_failure "full snapshot CAS $field" STOCK_LOCATION_STALE_PREVIEW confirm "$admin" "$request" "$(key)"
done
request="$(patch_request "$cas_request" expected.unapproved true)"
expect_failure 'snapshot unknown key' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$request" "$(key)"
request="$(patch_request "$cas_request" expected.version '"01"')"
expect_failure 'snapshot noncanonical version' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$request" "$(key)"
request="$(patch_request "$cas_request" expected.version '"9223372036854775808"')"
expect_failure 'snapshot bigint overflow' STOCK_LOCATION_INVALID_INPUT confirm "$admin" "$request" "$(key)"
missing_id="$(uid)"
request="$(patch_request "$cas_request" location_id "\"$missing_id\"")"
request="$(patch_request "$request" expected.id "\"$missing_id\"")"
expect_failure 'missing target' STOCK_LOCATION_NOT_FOUND confirm "$admin" "$request" "$(key)"
pass 'CAS binds every approved field, exact ID relation and canonical bigint'

# Explicit owner-only fixture reaches the bigint boundary without altering an issued receipt.
max_id="$(uid)"
sql "INSERT INTO public.store_stock_locations(id,code,name,version,created_at,updated_at) VALUES('$max_id','qa_max_version','Maximum version',9223372036854775807,'2020-01-01T00:00:00Z','2020-01-01T00:00:00Z');" >/dev/null
max_snapshot="$(snapshot "$admin" "$max_id")"
expect_failure 'version exhaustion' STOCK_LOCATION_VERSION_EXHAUSTED confirm "$admin" "$(change_request edit "$max_snapshot" Changed)" "$(key)"
pass 'maximum bigint version refuses before mutation'

current="$(snapshot "$admin" "$location_id")"
request="$(change_request deactivate "$current")"; operation_key="$(key)"
confirm "$admin" "$request" "$operation_key" >/dev/null
expect_failure 'inactive code remains reserved' STOCK_LOCATION_CODE_EXISTS confirm "$admin" "$(create_request qa_role_admin Duplicate)" "$(key)"
before="$(private_state)"
replay="$(confirm "$admin" "$original_request" "$original_key")"
expect_replay "$original_result" "$replay"
assert_eq "$(private_state)" "$before" 'Historical create replay changed state'
check_sql "(SELECT version>1 AND NOT is_active FROM public.store_stock_locations WHERE id='$location_id')" 'Current row must differ from historical creation'
pass 'inactive code stays reserved and later edits do not rewrite original create receipt'

expect_failure 'same key different authorized actor' STOCK_LOCATION_IDEMPOTENCY_CONFLICT confirm "$manager" "$original_request" "$original_key"
expect_failure 'same key changed request' STOCK_LOCATION_IDEMPOTENCY_CONFLICT confirm "$admin" "$(create_request qa_role_admin Altered)" "$original_key"
expect_failure 'same key nonstaff actor' STOCK_LOCATION_FORBIDDEN confirm "$customer" "$original_request" "$original_key"
before="$(private_state)"
edit_replay="$(confirm "$admin" "$edit_request" "$edit_key")"
expect_replay "$edited" "$edit_replay"
assert_eq "$(private_state)" "$before" 'Historical edit replay changed current state'
pass 'key replay binds original actor/request and returns original edit despite newer revisions'

for role in anon authenticated service_role; do
  for table in store_stock_locations store_stock_location_operations; do
    for query in \
      "SELECT count(*) FROM public.$table;" \
      "INSERT INTO public.$table DEFAULT VALUES;" \
      "DELETE FROM public.$table;" \
      "TRUNCATE public.$table;"; do
      expect_failure "$role direct $table" 'permission denied for table' role_query "$role" "$role" "$admin" "$query"
    done
  done
  expect_failure "$role direct metadata update" 'permission denied for table' role_query "$role" "$role" "$admin" \
    "UPDATE public.store_stock_locations SET name='Bypass',version=version+1 WHERE id='$location_id';"
  expect_failure "$role direct receipt update" 'permission denied for table' role_query "$role" "$role" "$admin" \
    "UPDATE public.store_stock_location_operations SET operation_key=repeat('a',64);"
done
expect_failure 'service cannot invoke internal staff helper' 'permission denied for function' role_query service_role service_role "$admin" \
  "SELECT public.store_stock_location_staff_v1('$admin');"
pass 'direct table reads/DML and internal helpers are denied even to service credentials'

receipt_id="$(jget "$original_result" receipt.receipt_id)"
expect_failure 'owner receipt update' STOCK_LOCATION_RECEIPT_IMMUTABLE sql \
  "UPDATE public.store_stock_location_operations SET actor_id='$manager' WHERE receipt_id='$receipt_id';"
expect_failure 'owner receipt delete' STOCK_LOCATION_RECEIPT_IMMUTABLE sql \
  "DELETE FROM public.store_stock_location_operations WHERE receipt_id='$receipt_id';"
expect_failure 'owner receipt truncate' STOCK_LOCATION_RECEIPT_IMMUTABLE sql \
  "TRUNCATE public.store_stock_location_operations;"
pass 'immutable operation receipts reject UPDATE, DELETE and TRUNCATE independently of grants'

for query in \
  "UPDATE public.store_stock_locations SET code='qa_forged',version=version+1 WHERE id='$location_id';" \
  "UPDATE public.store_stock_locations SET id=gen_random_uuid(),version=version+1 WHERE id='$location_id';" \
  "UPDATE public.store_stock_locations SET created_at=clock_timestamp(),version=version+1 WHERE id='$location_id';" \
  "UPDATE public.store_stock_locations SET name='Missing version advance' WHERE id='$location_id';"; do
  expect_failure 'immutable identity/version boundary' STOCK_LOCATION_IDENTITY_OR_VERSION_IMMUTABLE sql "$query"
done
pass 'location ID/code/creation time cannot be rewritten and version must advance'

# The existing broad legacy audit writer cannot fabricate a private operation.
# Its explicit fixture row is removed by the owner afterward so the original
# global-state fingerprint remains applicable.
legacy_key="$(key)"; legacy_request="$(create_request qa_legacy_forgery 'Real private operation')"
before_receipts="$(count_receipts)"
role_query authenticated authenticated "$admin" \
  "INSERT INTO public.store_audit_log(actor,action,entity,idempotency_key,before,after) VALUES('$admin','store.stock_location.operation.v1','store_stock_locations','$legacy_key','{}','{}');" >/dev/null
assert_eq "$(count_receipts)" "$before_receipts" 'Legacy audit insert created private receipt'
legacy_result="$(confirm "$admin" "$legacy_request" "$legacy_key")"
expect_fresh "$legacy_result" "$admin" "$legacy_request" "$legacy_key"
sql "DELETE FROM public.store_audit_log WHERE idempotency_key='$legacy_key';" >/dev/null
assert_eq "$(global_state)" "$global_before" 'Legacy permissions/categories changed'
pass 'legacy audit insertion cannot impersonate or consume the private operation namespace'

# Fault injection is fixture-only and explicitly removed. The canonical SQL,
# ACLs and actual role helper are never replaced to make these cases pass.
psqlq >/dev/null <<'SQL'
CREATE FUNCTION qa.fail_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.request->>'name' LIKE 'FAULT:%' THEN RAISE EXCEPTION 'QA_RECEIPT_FAILURE'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER qa_receipt_failure BEFORE INSERT ON public.store_stock_location_operations
  FOR EACH ROW EXECUTE FUNCTION qa.fail_receipt();
SQL
rollback_key="$(key)"
expect_failure 'receipt failure after create' QA_RECEIPT_FAILURE confirm "$admin" \
  "$(create_request qa_atomic_create 'FAULT:create')" "$rollback_key"
assert_eq "$(snapshot "$admin" "" qa_atomic_create)" null 'Failed receipt left created location'
request="$(create_request qa_atomic_create 'Created after rollback')"
result="$(confirm "$admin" "$request" "$rollback_key")"; expect_fresh "$result" "$admin" "$request" "$rollback_key"
atomic_id="$(jget "$result" receipt.location_id)"
atomic_snapshot="$(snapshot "$admin" "$atomic_id")"; rollback_edit_key="$(key)"
expect_failure 'receipt failure after edit' QA_RECEIPT_FAILURE confirm "$admin" \
  "$(change_request edit "$atomic_snapshot" 'FAULT:edit')" "$rollback_edit_key"
assert_json_eq "$(snapshot "$admin" "$atomic_id")" "$atomic_snapshot" 'Failed edit burned a version'
request="$(change_request edit "$atomic_snapshot" 'Edited after rollback')"
result="$(confirm "$admin" "$request" "$rollback_edit_key")"; expect_fresh "$result" "$admin" "$request" "$rollback_edit_key"
sql 'DROP TRIGGER qa_receipt_failure ON public.store_stock_location_operations; DROP FUNCTION qa.fail_receipt();' >/dev/null
pass 'receipt failure rolls back create/edit/version/key; exact unaffected state permits retry'

transaction_rollback_key="$(key)"; request="$(create_request qa_outer_rollback 'Rolled back outer transaction')"
before="$(private_state)"
psqlq -v actor="$admin" -v request="$request" -v key="$transaction_rollback_key" >"$tmp/outer-rollback.out" <<'SQL'
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL "request.jwt.claim.role"='service_role';
SELECT public.store_confirm_stock_location_v1(:'actor'::uuid,:'request'::jsonb,:'key');
ROLLBACK;
SQL
assert_eq "$(private_state)" "$before" 'Outer rollback left metadata or receipt'
result="$(confirm "$admin" "$request" "$transaction_rollback_key")"
expect_fresh "$result" "$admin" "$request" "$transaction_rollback_key"
pass 'outer transaction rollback releases the operation key without a committed receipt'

# Defensive receipt verification: a superuser-only malformed historical fixture
# has valid column shapes but a contradictory source request. It is never
# presented as a real operation created by the RPC.
corrupt_key="$(key)"
corrupt_request="$(create_request qa_role_admin 'Contradictory historical name')"
psqlq -v actor="$admin" -v id="$location_id" -v key="$corrupt_key" -v request="$corrupt_request" \
  -v after="$original_snapshot" -v recorded="$(jget "$original_result" receipt.recorded_at)" >/dev/null <<'SQL'
INSERT INTO public.store_stock_location_operations(operation_key,actor_id,location_id,request,before_snapshot,after_snapshot,recorded_at)
VALUES(:'key',:'actor'::uuid,:'id'::uuid,:'request'::jsonb,NULL,:'after'::jsonb,:'recorded'::timestamptz);
SQL
expect_failure 'contradictory stored receipt' STOCK_LOCATION_CORRUPT_RECEIPT confirm "$admin" "$corrupt_request" "$corrupt_key"
pass 'malformed stored source relation fails closed instead of fabricating replay success'

# Pagination reads current metadata in UUID order, including inactive rows only
# when explicitly requested. It does not infer chronology from UUID order.
cursor=
: >"$tmp/pages.jsonl"
for ((i=0;i<100;i++)); do
  page="$(read_list "$admin" true "$cursor" 2)"
  printf '%s\n' "$page" >>"$tmp/pages.jsonl"
  if [[ "$(jget "$page" complete)" = true ]]; then break; fi
  cursor="$(jget "$page" next_cursor)"
done
((i<100)) || fail 'Pagination did not terminate'
expected_ids="$(sql "SELECT coalesce(jsonb_agg(id ORDER BY id),'[]'::jsonb) FROM public.store_stock_locations;")"
python3 - "$tmp/pages.jsonl" "$expected_ids" <<'PY'
import json,sys
pages=[json.loads(x) for x in open(sys.argv[1],encoding="utf-8")]
ids=[]
for p in pages:
    assert p["coverage"]=="location_directory_only" and p["schema_version"]==1
    assert len(p["items"])<=2
    assert (p["next_cursor"] is None) if p["complete"] else (len(p["items"])==2 and p["next_cursor"]==p["items"][-1]["id"])
    ids.extend(x["id"] for x in p["items"])
assert ids==json.loads(sys.argv[2]) and len(ids)==len(set(ids))
assert pages[-1]["complete"] is True
PY
tail_page="$(read_list "$admin" true ffffffff-ffff-ffff-ffff-ffffffffffff 2)"
assert_eq "$(jget "$tail_page" items)" '[]' 'End cursor must return an actual empty page'
assert_eq "$(jget "$tail_page" complete)" true 'End cursor completeness'
assert_eq "$(jget "$tail_page" next_cursor)" null 'End cursor continuation'
pass 'bounded UUID keyset traversal is complete without duplicate rows or chronology claims'

timezone_snapshot="$(role_query service_role service_role "$admin" \
  "SET LOCAL TIME ZONE 'Asia/Kuala_Lumpur'; SELECT public.store_stock_location_snapshot_v1('$admin','$location_id',NULL)->'location';")"
assert_json_eq "$timezone_snapshot" "$(snapshot "$admin" "$location_id")" 'Snapshot bytes changed with caller timezone'
[[ "$(jget "$timezone_snapshot" updated_at)" = *+00:00 ]] || fail 'Snapshot did not retain UTC serialization'
pass 'caller timezone cannot change the opaque approved UTC snapshot'

request="$(create_request qa_race_same_key 'Concurrent same key')"; operation_key="$(key)"
race_confirm 'same-key create' "$admin" "$request" "$operation_key" COMMIT "$admin" "$request" "$operation_key" success
first="$(first_json "$tmp/first.out")"; second="$(first_json "$tmp/second.out")"
expect_fresh "$first" "$admin" "$request" "$operation_key"; expect_replay "$first" "$second"
assert_eq "$(count_locations)" "$((race_before_locations+1))" 'Same-key create location count'
assert_eq "$(count_receipts)" "$((race_before_receipts+1))" 'Same-key create receipt count'
race_id="$(jget "$first" receipt.location_id)"
pass 'same-key create waits on the real lock and commits one generated identity/receipt'

request_a="$(create_request qa_race_payload 'First payload')"
request_b="$(create_request qa_race_payload 'Different payload')"; operation_key="$(key)"
race_confirm 'same key different payload' "$admin" "$request_a" "$operation_key" COMMIT "$admin" "$request_b" "$operation_key" STOCK_LOCATION_IDEMPOTENCY_CONFLICT
assert_eq "$(count_locations)" "$((race_before_locations+1))" 'Payload conflict location count'
assert_eq "$(count_receipts)" "$((race_before_receipts+1))" 'Payload conflict receipt count'
assert_eq "$(jget "$(snapshot "$admin" "" qa_race_payload)" name)" 'First payload' 'Conflicting payload altered winner'
pass 'same key/different payload waits then refuses without a second mutation'

request_a="$(create_request qa_race_code 'Unique-code winner')"
request_b="$(create_request qa_race_code 'Unique-code loser')"
key_a="$(key)"; key_b="$(key)"
race_confirm 'different keys same code' "$admin" "$request_a" "$key_a" COMMIT "$admin" "$request_b" "$key_b" STOCK_LOCATION_CODE_EXISTS
assert_eq "$(count_locations)" "$((race_before_locations+1))" 'Unique-code location count'
assert_eq "$(count_receipts)" "$((race_before_receipts+1))" 'Unique-code receipt count'
check_sql "NOT EXISTS(SELECT 1 FROM public.store_stock_location_operations WHERE operation_key='$key_b')" 'Losing code attempt consumed key'
pass 'unique-code constraint resolves separate-key create contention without a phantom receipt'

race_snapshot="$(snapshot "$admin" "$race_id")"
request_a="$(change_request edit "$race_snapshot" 'CAS winner')"
request_b="$(change_request edit "$race_snapshot" 'CAS loser')"; key_a="$(key)"; key_b="$(key)"
race_confirm 'same row different keys' "$admin" "$request_a" "$key_a" COMMIT "$admin" "$request_b" "$key_b" STOCK_LOCATION_STALE_PREVIEW
assert_eq "$(count_locations)" "$race_before_locations" 'CAS race changed location count'
assert_eq "$(count_receipts)" "$((race_before_receipts+1))" 'CAS race receipt count'
assert_eq "$(jget "$(snapshot "$admin" "$race_id")" name)" 'CAS winner' 'CAS loser overwrote winner'
assert_eq "$(jget "$(snapshot "$admin" "$race_id")" version)" 2 'CAS race incremented twice'
pass 'different-key edits wait on the row and stale approved state cannot overwrite the winner'

race_snapshot="$(snapshot "$admin" "$race_id")"
request="$(change_request edit "$race_snapshot" 'Same-key edit')"; operation_key="$(key)"
race_confirm 'same-key edit' "$admin" "$request" "$operation_key" COMMIT "$admin" "$request" "$operation_key" success
first="$(first_json "$tmp/first.out")"; second="$(first_json "$tmp/second.out")"
expect_fresh "$first" "$admin" "$request" "$operation_key"; expect_replay "$first" "$second"
assert_eq "$(count_locations)" "$race_before_locations" 'Edit replay changed location count'
assert_eq "$(count_receipts)" "$((race_before_receipts+1))" 'Edit replay receipt count'
assert_eq "$(jget "$(snapshot "$admin" "$race_id")" version)" 3 'Same-key edit incremented twice'
pass 'same-key edit waits and returns one original receipt/version increment'

request="$(create_request qa_race_rollback 'Rollback contender')"; operation_key="$(key)"
race_confirm 'same-key first rollback' "$admin" "$request" "$operation_key" ROLLBACK "$admin" "$request" "$operation_key" success
second="$(first_json "$tmp/second.out")"; expect_fresh "$second" "$admin" "$request" "$operation_key"
assert_eq "$(count_locations)" "$((race_before_locations+1))" 'Rollback race location count'
assert_eq "$(count_receipts)" "$((race_before_receipts+1))" 'Rollback race receipt count'
pass 'same-key waiter succeeds fresh after the first operation rolls back'

request_a="$(create_request qa_race_code_rollback 'Rolled back code')"
request_b="$(create_request qa_race_code_rollback 'Committed code')"; key_a="$(key)"; key_b="$(key)"
race_confirm 'code reservation rollback' "$admin" "$request_a" "$key_a" ROLLBACK "$admin" "$request_b" "$key_b" success
second="$(first_json "$tmp/second.out")"; expect_fresh "$second" "$admin" "$request_b" "$key_b"
assert_eq "$(count_locations)" "$((race_before_locations+1))" 'Code rollback race location count'
assert_eq "$(count_receipts)" "$((race_before_receipts+1))" 'Code rollback race receipt count'
check_sql "NOT EXISTS(SELECT 1 FROM public.store_stock_location_operations WHERE operation_key='$key_a')" 'Rolled-back key retained a receipt'
pass 'unique-code waiter succeeds after the first create rolls back'

# Competing DELETE and UPDATE both hold a qualifying role row. Confirm's NOWAIT
# row lock must refuse while the old committed role remains visible to its read.
for role_change in delete update; do
  gate_open
  if [[ "$role_change" = delete ]]; then
    mutation="DELETE FROM public.user_roles WHERE user_id='$revocable';"
  else
    mutation="UPDATE public.user_roles SET role='player' WHERE user_id='$revocable';"
  fi
  PGAPPNAME="${db}_rolehold_$barrier_sequence" psqlq -v mutation="$mutation" -v gate="$gate_sql_key" >"$tmp/rolehold.out" 2>&1 <<'SQL' &
SET statement_timeout='12s';
BEGIN;
:mutation
SELECT pg_advisory_xact_lock(:'gate'::bigint);
ROLLBACK;
SQL
  role_pid=$!; pids+=("$role_pid")
  wait_query "SELECT EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_stat_activity g ON g.pid=ANY(pg_blocking_pids(a.pid)) WHERE a.datname='$db' AND a.application_name='${db}_rolehold_$barrier_sequence' AND a.wait_event_type='Lock' AND g.application_name='${db}_gate_$barrier_sequence');" 'qualifying role mutation acquired its row lock'
  expect_failure "qualifying role $role_change locked" STOCK_LOCATION_BUSY confirm "$revocable" \
    "$(create_request "qa_role_busy_$role_change" 'Must refuse')" "$(key)"
  gate_release
  wait "$role_pid" || { cat "$tmp/rolehold.out"; fail 'Role-holder backend'; }
done
sql "DELETE FROM public.user_roles WHERE user_id='$revocable';" >/dev/null
expect_failure 'committed qualifying-role revoke' STOCK_LOCATION_FORBIDDEN confirm "$revocable" \
  "$(create_request qa_revoked Denied)" "$(key)"
pass 'uncommitted role DELETE/UPDATE refuse NOWAIT with no effects; committed revoke forbids'

# Converse direction: a completed operation still inside its transaction retains
# FOR SHARE. The role revoker must wait until that transaction is released.
request="$(create_request qa_retained_role 'Authority retained until commit')"; operation_key="$(key)"
before_receipts="$(count_receipts)"
gate_open
start_first "$manager" "$request" "$operation_key" COMMIT
PGAPPNAME="${db}_revoker_$barrier_sequence" psqlq -v actor="$manager" >"$tmp/revoker.out" 2>&1 <<'SQL' &
SET statement_timeout='12s';
DELETE FROM public.user_roles WHERE user_id=:'actor'::uuid;
SQL
revoker_pid=$!; pids+=("$revoker_pid")
wait_query "SELECT EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_stat_activity b ON b.pid=ANY(pg_blocking_pids(a.pid)) WHERE a.datname='$db' AND a.application_name='${db}_revoker_$barrier_sequence' AND a.wait_event_type='Lock' AND b.application_name='${db}_first_$barrier_sequence');" 'role revoker blocked by confirmed operation'
gate_release
wait "$first_pid" || { cat "$tmp/first.out"; fail 'Retained-role first backend'; }
wait "$revoker_pid" || { cat "$tmp/revoker.out"; fail 'Retained-role revoker'; }
first="$(first_json "$tmp/first.out")"; expect_fresh "$first" "$manager" "$request" "$operation_key"
assert_eq "$(count_receipts)" "$((before_receipts+1))" 'Retained-role receipt count'
expect_failure 'revoked actor cannot read original receipt' STOCK_LOCATION_FORBIDDEN confirm "$manager" "$request" "$operation_key"
pass 'qualifying role remains SHARE-locked through commit, then revoked actor cannot replay'

# Remove the last grant after initial role validation but while the command waits
# for its per-key lock. No qualifying row is available to lock on continuation.
request="$(create_request qa_role_key_wait 'Must not commit after revoke')"; operation_key="$(key)"
before="$(private_state)"
gate_open
domain_key="$(sql "SELECT hashtextextended('ilwir.stock-location.v1:$operation_key',0);")"
printf "SELECT pg_advisory_lock(%s);\n" "$domain_key" >&"$gate_fd"
wait_query "SELECT (SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE a.datname='$db' AND a.application_name='${db}_gate_$barrier_sequence' AND l.locktype='advisory' AND l.granted)>=2;" 'controller operation-key lock'
PGAPPNAME="${db}_keywait_$barrier_sequence" confirm "$key_wait_actor" "$request" "$operation_key" >"$tmp/keywait.out" 2>&1 &
keywait_pid=$!; pids+=("$keywait_pid")
wait_query "SELECT EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_stat_activity g ON g.pid=ANY(pg_blocking_pids(a.pid)) WHERE a.datname='$db' AND a.application_name='${db}_keywait_$barrier_sequence' AND a.wait_event_type='Lock' AND g.application_name='${db}_gate_$barrier_sequence');" 'command passed initial role check and waits for operation key'
sql "DELETE FROM public.user_roles WHERE user_id='$key_wait_actor';" >/dev/null
printf "SELECT pg_advisory_unlock(%s);\n" "$domain_key" >&"$gate_fd"
gate_release
if wait "$keywait_pid"; then cat "$tmp/keywait.out"; fail 'Role removed during key wait was accepted'; fi
grep -Fq STOCK_LOCATION_FORBIDDEN "$tmp/keywait.out" || { cat "$tmp/keywait.out"; fail 'Wrong after-wait role refusal'; }
assert_eq "$(private_state)" "$before" 'After-wait role refusal changed private state'
pass 'role removed during key wait cannot be replaced by an unlocked authority read'

assert_eq "$(global_state)" "$global_before" 'Directory package changed existing stock/order/audit/helper state'
check_sql "(SELECT stock=19 AND reserved=4 FROM public.product_variants)" 'Global inventory changed'
check_sql "(SELECT count(*)=1 FROM public.store_audit_log)" 'Generic/canonical audit side effect was invented'
pass 'all directory operations preserve global stock, reservations, orders and existing audit authority'
assert_eq "$checks" 34 'Unexpected native acceptance group count'
echo 'NATIVE STOCK LOCATIONS: 34 groups passed'
