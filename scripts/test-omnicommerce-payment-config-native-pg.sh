#!/usr/bin/env bash
# Disposable local PostgreSQL only. Fake Vault fixture, no network/provider calls.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_payment_config_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
createdb "$db"
trap 'rc=$?; if [[ $rc != 0 ]]; then cat "$tmp/a" "$tmp/b" "$tmp/denied" 2>/dev/null || true; fi; dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q -f src/test/fixtures/omnicommerce-payment-config-native-bootstrap.sql >/dev/null
q -f supabase/migrations/20261024100000_hitpay_admin_settings.sql >/dev/null
q -c "ALTER TABLE hitpay_settings ADD COLUMN live_webhook_url text, ADD COLUMN hitpay_enabled boolean NOT NULL DEFAULT true, ADD COLUMN whatsapp_enabled boolean NOT NULL DEFAULT false, ADD COLUMN duitnow_enabled boolean NOT NULL DEFAULT true, ADD COLUMN domain_rules jsonb NOT NULL DEFAULT '{\"store\":{\"hitpay\":true,\"whatsapp\":true,\"duitnow\":true}}'; INSERT INTO hitpay_settings(id,mode) VALUES (1,'sandbox');" >/dev/null
awk '/^CREATE OR REPLACE FUNCTION public.admin_update_payment_rail\(/ {p=1} /^CREATE OR REPLACE FUNCTION public.admin_update_domain_rule\(/ {p=0} p {print}' supabase/migrations/20261031000000_multirail_payment_orchestration.sql | q >/dev/null
awk '/^CREATE OR REPLACE FUNCTION public.admin_update_domain_rule\(/ {p=1} /^-- 4\./ {p=0} p {print}' supabase/migrations/20261101093000_rail_scoping_and_product_rails.sql | q >/dev/null
q -f docs/agentic/omnicommerce/payment-config-revision-candidate.sql >/dev/null
actor=00000000-0000-4000-8000-000000000001
other=00000000-0000-4000-8000-000000000002
q -c "INSERT INTO user_roles VALUES ('$actor','admin'),('$other','user');" >/dev/null
service='SET ROLE service_role;'
rev(){ q -c 'SELECT public.hitpay_config_revision_v1()'; }
call(){ printf "SELECT public.hitpay_confirm_config_v1('%s','%s','%s','%s'::jsonb,%s);" "$1" "$2" "$3" "$4" "$5"; }
a="$(printf 'a%.0s' {1..64})"; b="$(printf 'b%.0s' {1..64})"; c="$(printf 'c%.0s' {1..64})"; d="$(printf 'd%.0s' {1..64})"; e="$(printf 'e%.0s' {1..64})"
old="$(rev)"
rail='{"kind":"rail","rail":"whatsapp","enabled":true}'
mode='{"kind":"mode","target":"sandbox"}'
PGAPPNAME="${db}_a" q -c "BEGIN; $service $(call "$actor" "$old" "$a" "$rail" NULL) SELECT pg_sleep(3); COMMIT;" >"$tmp/a" 2>&1 & x=$!
waiting=0
for i in {1..100}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1 ]]; then waiting=1; break; fi
 sleep .03
done
[[ "$waiting" = 1 ]]
PGAPPNAME="${db}_b" q -c "$service $(call "$actor" "$old" "$b" "$mode" NULL)" >"$tmp/b" 2>&1 & y=$!
waiting=0
for i in {1..70}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1 ]]; then waiting=1; break; fi
 sleep .03
done
wait "$x"
if wait "$y"; then cat "$tmp/b"; exit 1; fi
[[ "$waiting" = 1 ]]
grep -q PAYMENT_CONFIG_STALE "$tmp/b"
[[ "$(q -c 'SELECT whatsapp_enabled FROM hitpay_settings')" = t ]]
[[ "$(q -c "SELECT count(*) FROM admin_audit_log WHERE action='hitpay.config_confirmed_v1'")" = 1 ]]
[[ "$(rev)" != "$old" ]]
[[ "$(q -c "SELECT metadata->'previous_change'->>'enabled' FROM admin_audit_log WHERE action='hitpay.config_confirmed_v1'")" = false ]]
echo 'PASS competing confirmations serialize, stale revision fails, inverse recorded'
q -c "$service $(call "$actor" "$old" "$a" "$rail" NULL)" | grep -q '"replayed": true'
if q -c "$service $(call "$actor" "$old" "$a" "$mode" NULL)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q PAYMENT_CONFIG_REPLAY_CONFLICT "$tmp/denied"
echo 'PASS exact replay and changed payload denial'
old="$(rev)"
q -c "BEGIN; $service $(call "$actor" "$old" "$c" "$mode" NULL) ROLLBACK;" >/dev/null
[[ "$(rev)" = "$old" ]]
[[ "$(q -c "SELECT count(*) FROM admin_audit_log WHERE metadata->>'operation_key'='$c'")" = 0 ]]
q -c "$service $(call "$actor" "$old" "$c" "$mode" NULL)" | grep -q '"replayed": false'
echo 'PASS rollback removes audit and configuration update; retry succeeds'
old="$(rev)"
q -c "INSERT INTO hitpay_secret_meta(slot) VALUES('sandbox_api_key')" >/dev/null
if q -c "$service $(call "$actor" "$old" "$d" "$mode" NULL)" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q PAYMENT_CONFIG_STALE "$tmp/denied"
echo 'PASS credential rotation invalidates preview'
old="$(rev)"
for cmd in "$(call "$other" "$old" "$d" "$mode" NULL)" "$(call "$actor" "$old" "$d" '{"kind":"mode","target":"live"}' NULL)" "$(call "$actor" "$old" "$d" '{"kind":"domain","domain":"memberships","rail":"duitnow","enabled":true}' NULL)"; do
 if q -c "$service $cmd" >"$tmp/denied" 2>&1; then exit 1; fi
done
[[ "$(q -c 'SELECT mode FROM hitpay_settings')" = sandbox ]]
echo 'PASS role, unverified live activation and locked membership rail denied'
q -c "INSERT INTO hitpay_secret_meta(slot) VALUES('live_api_key'),('live_salt'); INSERT INTO orders VALUES('00000000-0000-0000-0000-000000000003','sandbox'); INSERT INTO webhook_events(provider,event_type,signature_valid,http_status,payment_id,order_id) VALUES('hitpay','ilwir_live_order_verified_v1',true,200,'fake-fixture-payment','00000000-0000-0000-0000-000000000003');" >/dev/null
old="$(rev)"
for proof in "'ok'" "'GO LIVE REAL MONEY'"; do
 if q -c "$service $(call "$actor" "$old" "$e" '{"kind":"mode","target":"live"}' "$proof")" >"$tmp/denied" 2>&1; then exit 1; fi
 grep -q PAYMENT_CONFIG_LIVE_NOT_READY "$tmp/denied"
done
[[ "$(q -c 'SELECT mode FROM hitpay_settings')" = sandbox ]]
echo 'PASS service RPC cannot activate with bare attestation or sandbox receipt'

[[ "$(q -c "SELECT has_function_privilege('authenticated','public.hitpay_confirm_config_v1(uuid,text,text,jsonb,text)','EXECUTE') OR has_function_privilege('service_role','public.hitpay_admin_set_mode(text,uuid,text)','EXECUTE') OR has_function_privilege('service_role','public.admin_update_payment_rail(uuid,text,boolean)','EXECUTE')")" = f ]]
echo 'PASS client and legacy direct-RPC bypass denied'
echo '7/7 native payment configuration checks passed'
