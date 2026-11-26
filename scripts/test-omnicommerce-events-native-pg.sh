#!/usr/bin/env bash
# Disposable local PostgreSQL only.
set -euo pipefail
# Dedicated disposable local PostgreSQL only.
[[ "${ILWIR_ISOLATED_PG_APPROVED:-}" = "1" ]] || { echo 'Explicit isolated PostgreSQL runner approval required' >&2; exit 2; }
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
db="omni_event_qa_${BASHPID}_$(date +%s)"
tmp="$(mktemp -d)"
createdb "$db"
trap 'dropdb --if-exists "$db"; rm -rf "$tmp"' EXIT
q() { psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q -c 'SELECT version();'
q -f src/test/fixtures/omnicommerce-event-native-bootstrap.sql >/dev/null
q -f docs/agentic/omnicommerce/canonical-event-producer-candidate.sql >/dev/null
p=00000000-0000-4000-8000-000000000001
v=00000000-0000-4000-8000-000000000002
k=00000000-0000-4000-8000-000000000003
m=00000000-0000-4000-8000-000000000004
n=00000000-0000-4000-8000-000000000005
o=00000000-0000-4000-8000-000000000006
pay=00000000-0000-4000-8000-000000000007
r=00000000-0000-4000-8000-000000000008
e=00000000-0000-4000-8000-000000000009
q >/dev/null <<SQL
INSERT INTO products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title) VALUES ('$p','physical','draft',false,false,1000,'MYR','PRIVATE-MARKER');
UPDATE products SET status='published',is_active=true,catalog_visible=true WHERE id='$p';
UPDATE products SET price_cents=1200 WHERE id='$p';
UPDATE products SET status='draft',catalog_visible=false WHERE id='$p';
UPDATE products SET status='published',catalog_visible=true WHERE id='$p';
UPDATE products SET status='published' WHERE id='$p';
INSERT INTO product_variants VALUES ('$v','$p',1200,5,0);
UPDATE product_variants SET stock=10,reserved=1,price_cents=1300 WHERE id='$v';
INSERT INTO product_packages VALUES ('$k','$p',1000);
UPDATE product_packages SET price_cents=1300 WHERE id='$k';
INSERT INTO product_images VALUES ('$m','$p','PRIVATE-MARKER'),('$n','$p','PRIVATE-MARKER');
INSERT INTO orders(id,status,total_cents,currency,customer_email) VALUES ('$o','pending',1300,'MYR','PRIVATE-MARKER');
INSERT INTO order_items VALUES ('$o','$v');
UPDATE orders SET commerce_quote='{}' WHERE id='$o';
INSERT INTO payments VALUES ('$pay','$o','pending',1300);
UPDATE payments SET status='succeeded' WHERE id='$pay';
UPDATE orders SET status='paid' WHERE id='$o';
UPDATE orders SET status='paid' WHERE id='$o';
INSERT INTO refund_requests VALUES ('$r','$o','processing',null,null,1300);
UPDATE refund_requests SET status='refunded',provider_ref='PRIVATE-MARKER',settled_at=now() WHERE id='$r';
UPDATE orders SET status='refunded' WHERE id='$o';
INSERT INTO product_entitlements VALUES ('$e','$o','$p','active');
UPDATE product_entitlements SET status='revoked' WHERE id='$e';
SQL
[[ "$(q -c "SELECT string_agg(event_type,',' ORDER BY aggregate_revision) FROM store_omni_events_v1 WHERE aggregate_kind='product'")" = 'product.updated,product.published,product.updated,price.changed,product.unpublished,product.published' ]]
echo 'PASS lifecycle, republish, price and no-op suppression'
[[ "$(q -c "SELECT count(DISTINCT event_type) FROM store_omni_events_v1")" = 13 ]]
[[ "$(q -c "SELECT count(*) FROM store_omni_events_v1 WHERE payload::text LIKE '%PRIVATE-MARKER%'")" = 0 ]]
echo 'PASS thirteen event types and sanitized payloads'
[[ "$(q -c "SELECT string_agg(event_type,',' ORDER BY aggregate_revision) FROM store_omni_events_v1 WHERE aggregate_kind='order'")" = 'order.created,order.paid,order.refunded' ]]
echo 'PASS authoritative quote/paid/refund transition deduplication'
before="$(q -c 'SELECT count(*) FROM store_omni_events_v1')"
q -c "BEGIN; UPDATE products SET price_cents=999 WHERE id='$p'; ROLLBACK;" >/dev/null
[[ "$(q -c 'SELECT count(*) FROM store_omni_events_v1')" = "$before" ]]
[[ "$(q -c 'SELECT price_cents FROM products')" = 1200 ]]
echo 'PASS authority and events roll back together'
PGAPPNAME="${db}_a" q -c "BEGIN; UPDATE product_images SET url='a' WHERE id='$m'; SELECT pg_sleep(3); COMMIT;" >"$tmp/a" 2>&1 & a=$!
waiting=0
for i in {1..100}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_a' AND wait_event='PgSleep'")" = 1 ]]; then waiting=1; break; fi
 sleep .03
done
[[ "$waiting" = 1 ]]
PGAPPNAME="${db}_b" q -c "UPDATE product_images SET url='b' WHERE id='$n'" >"$tmp/b" 2>&1 & b=$!
waiting=0
for i in {1..70}; do
 if [[ "$(q -c "SELECT count(*) FROM pg_stat_activity WHERE datname='$db' AND application_name='${db}_b' AND wait_event_type='Lock'")" = 1 ]]; then waiting=1; break; fi
 sleep .03
done
wait "$a"; wait "$b"
[[ "$waiting" = 1 ]]
[[ "$(q -c "SELECT string_agg(aggregate_revision::text,',' ORDER BY aggregate_revision) FROM store_omni_events_v1 WHERE aggregate_kind='product_media'")" = '1,2,3,4' ]]
echo 'PASS independent media writes serialize same-aggregate revisions'
q -c "SET ROLE authenticated; INSERT INTO store_audit_log(action,entity) VALUES ('legacy','test')" >/dev/null
if q -c "SET ROLE authenticated; SELECT * FROM store_omni_events_v1" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q 'permission denied' "$tmp/denied"
if q -c "SET ROLE authenticated; INSERT INTO store_audit_log(action,entity,entity_id,event_type,schema_version,aggregate_kind,aggregate_id,aggregate_revision,transaction_identity,occurred_at,idempotency_key,event_payload) VALUES ('omni.event.v1','product','$p','product.published',1,'product','$p',99,'fake',now(),'omni:v1:product:$p:99','{}')" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q 'row-level security' "$tmp/denied"
if q -c "SET ROLE authenticated; INSERT INTO store_audit_log(action,entity,idempotency_key) VALUES ('legacy','test','omni:v1:product:$p:99')" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q 'row-level security' "$tmp/denied"
echo 'PASS authenticated legacy audit allowed, canonical read, key squatting and forgery denied'
if q -c "SET ROLE service_role; UPDATE store_audit_log SET event_payload='{}' WHERE event_type IS NOT NULL" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q OMNI_EVENT_IMMUTABLE "$tmp/denied"
if q -c "SET ROLE service_role; DELETE FROM store_audit_log WHERE event_type IS NOT NULL" >"$tmp/denied" 2>&1; then exit 1; fi
grep -q OMNI_EVENT_IMMUTABLE "$tmp/denied"
[[ "$(q -c "SET ROLE service_role; SELECT count(*) FROM store_omni_events_v1" | tail -1)" -gt 0 ]]
echo 'PASS service read, canonical mutation denied'
echo '7/7 native event producer checks passed'
