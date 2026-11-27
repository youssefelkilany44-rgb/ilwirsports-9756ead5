#!/usr/bin/env bash
set -euo pipefail
# Never execute on a shared or production database host.
[[ "${ILWIR_ISOLATED_PG_APPROVED:-}" = "1" ]] || { echo "Explicit isolated PostgreSQL runner approval required" >&2; exit 2; }
unset PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
# Reuse only the actual isolated database setup from the marketing test.
# It creates and drops a uniquely named DB; no production connection.
source <(sed '/^admin=00000000/,$d' scripts/test-omnicommerce-marketing-native-pg.sh | sed '/^cd /d;s/db="omni_marketing_/db="omni_wishlist_/')
q <<'SQL'
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TYPE app_role AS ENUM('admin');
CREATE FUNCTION public.has_role(uuid,app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.get_cron_secret() RETURNS text LANGUAGE sql AS $$ SELECT NULL::text $$;
CREATE TABLE products(id uuid PRIMARY KEY,slug text,title text,currency text,price_cents int,billing_model text,product_kind text,preorder boolean,requires_package boolean,publicly_visible boolean,early_access_until timestamptz);
CREATE TABLE product_variants(id uuid PRIMARY KEY,product_id uuid REFERENCES products(id),package_id uuid,size text,color text,price_cents int,stock int,reserved int);
CREATE TABLE product_packages(id uuid PRIMARY KEY,product_id uuid REFERENCES products(id));
CREATE TABLE wishlists(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,product_id uuid REFERENCES products(id),created_at timestamptz DEFAULT now());
ALTER TABLE wishlists ENABLE ROW LEVEL SECURITY;
CREATE VIEW store_public_products AS SELECT * FROM products WHERE publicly_visible;
CREATE VIEW store_public_product_variants AS SELECT v.*,greatest(coalesce(v.stock,0)-coalesce(v.reserved,0),0) AS available FROM product_variants v JOIN store_public_products p ON p.id=v.product_id;
CREATE VIEW store_public_product_packages AS SELECT v.* FROM product_packages v JOIN store_public_products p ON p.id=v.product_id;
SQL
# Actual original wishlist schema/triggers; net.http_post failure is handled by original helper.
q -f supabase/migrations/20260705233844_cd3c00f3-8e24-46df-a516-d6ade71f55a9.sql >/dev/null
p=00000000-0000-4000-8000-000000000010
v=00000000-0000-4000-8000-000000000011
u=00000000-0000-4000-8000-000000000021
w=00000000-0000-4000-8000-000000000031
g=00000000-0000-4000-8000-000000000032
q -c "INSERT INTO products VALUES('$p','kit','Kit','MYR',1000,'one_time','physical',false,false,true,NULL); INSERT INTO product_variants VALUES('$v','$p',NULL,'M','Green',NULL,12,12); INSERT INTO auth.users VALUES('$u','user@example.invalid',now()); INSERT INTO wishlists(id,user_id,product_id,created_at) VALUES('$w','$u','$p',now()-interval '1 hour'); INSERT INTO wishlists(id,guest_email,user_id,product_id,created_at) VALUES('$g','guest@example.invalid',NULL,'$p',now()-interval '1 hour'); INSERT INTO marketing_email_consent(user_id,opted_in,opted_in_at) VALUES('$u',true,now()); INSERT INTO wishlist_alert_events(kind,product_id,old_value,new_value,event_key) VALUES('price_drop','$p',1200,1000,'legacy')" >/dev/null
q -f supabase/migrations/20261124224700_omnicommerce_wishlist_alert_delivery.sql >/dev/null
test "$(q -c "SELECT delivery_state FROM wishlist_alert_events WHERE event_key='legacy'")" = legacy_unverified
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = disabled
if q -c "SET ROLE authenticated; SELECT omni_wishlist_alert_claim()" >"$tmp/acl" 2>&1;then exit 1;fi
grep -q 'permission denied' "$tmp/acl"
if q -c "SET ROLE service_role; INSERT INTO wishlist_alert_log(wishlist_id,product_id,alert_type,event_key,recipient_email) VALUES('$w','$p','price_drop','bypass','fixture@example.invalid')" >"$tmp/legacy" 2>&1;then exit 1;fi
grep -q 'permission denied' "$tmp/legacy"
q -c "UPDATE omni_wishlist_alert_policy SET enabled=true" >/dev/null
# Reservation release creates a real sellable transition, despite unchanged raw stock.
q -c "UPDATE product_variants SET reserved=10 WHERE id='$v'" >/dev/null
test "$(q -c "SELECT count(*) FROM wishlist_alert_events WHERE source_contract='sellable_v2' AND kind='back_in_stock' AND old_value=0 AND new_value=2")" = 1
# Actual clock gate first, then modify only fixture function clock checks for deterministic daytime.
hour="$(q -c "SELECT extract(hour FROM clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::int")"
if ((hour<8||hour>=22));then test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = quiet_hours;fi
for fn in 'omni_wishlist_alert_claim()' 'omni_wishlist_alert_begin(bigint,uuid,uuid)';do
 q -c "SELECT pg_get_functiondef('$fn'::regprocedure)" | sed "s/t=(n AT TIME ZONE 'Asia\/Kuala_Lumpur')::time;/t=time '12:00';/g" > "$tmp/fn.sql"
 grep -q "t=time '12:00'" "$tmp/fn.sql"
 q -f "$tmp/fn.sql" >/dev/null
done
# Default-true historical preferences are not consent.
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = skipped
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = skipped
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = completed
q -c "UPDATE wishlists SET alert_prefs='{\"confirmed\":true,\"back_in_stock\":true,\"price_drop\":true,\"low_stock\":true}' WHERE id='$w'; UPDATE product_variants SET reserved=12 WHERE id='$v'; UPDATE product_variants SET reserved=9 WHERE id='$v'" >/dev/null
# Claim in competing database sessions; only one ready reservation.
q -c "SELECT omni_wishlist_alert_claim()" > "$tmp/a" & pa=$!
q -c "SELECT omni_wishlist_alert_claim()" > "$tmp/b" & pb=$!
wait "$pa";wait "$pb"
test "$(grep -l '"state": "ready"' "$tmp/a" "$tmp/b" | wc -l)" = 1
eid="$(q -c "SELECT id FROM wishlist_alert_events WHERE delivery_state='leased'")"
token="$(q -c "SELECT delivery_lease_token FROM wishlist_alert_events WHERE id=$eid")"
# Stock disappeared before send -> stale and no promo reservation.
q -c "UPDATE product_variants SET reserved=12 WHERE id='$v'" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_begin($eid,'$token','$u')->>'state'")" = stale
test "$(q -c "SELECT count(*) FROM promo_delivery_reservations")" = 0
# Valid fresh event, explicit consent, actual receipt.
q -c "UPDATE product_variants SET reserved=9 WHERE id='$v'" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = ready
eid="$(q -c "SELECT id FROM wishlist_alert_events WHERE delivery_state='leased'")"
token="$(q -c "SELECT delivery_lease_token FROM wishlist_alert_events WHERE id=$eid")"
test "$(q -c "SELECT omni_wishlist_alert_begin($eid,'$token','$u')->>'state'")" = started
test "$(q -c "SELECT omni_wishlist_alert_begin($eid,'$token','$u')->>'state'")" = lost
test "$(q -c "SELECT omni_wishlist_alert_settle($eid,'$token','accepted','fixture-provider')->>'provider_accepted'")" = true
if q -c "SELECT omni_wishlist_alert_settle($eid,'$token','accepted','replay')" >"$tmp/replay" 2>&1;then exit 1;fi
grep -q alert_lease_lost "$tmp/replay"
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = skipped
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = completed
# Price event repeated at the same price must create independent event keys,
# but cap shared with all promotional sends prevents a second email.
q -c "UPDATE products SET price_cents=900 WHERE id='$p'" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = ready
eid="$(q -c "SELECT id FROM wishlist_alert_events WHERE delivery_state='leased'")"
token="$(q -c "SELECT delivery_lease_token FROM wishlist_alert_events WHERE id=$eid")"
test "$(q -c "SELECT omni_wishlist_alert_begin($eid,'$token','$u')->>'state'")" = skipped
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = skipped
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = completed
# Pre-start retry is bounded, expired started attempt is not resent.
q -c "UPDATE promo_delivery_reservations SET reserved_at=now()-interval '2 days'; UPDATE products SET price_cents=1000 WHERE id='$p'; UPDATE products SET price_cents=900 WHERE id='$p'" >/dev/null
test "$(q -c "SELECT count(*) FROM wishlist_alert_events WHERE source_contract='sellable_v2' AND kind='price_drop'")" = 2
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = ready
eid="$(q -c "SELECT id FROM wishlist_alert_events WHERE delivery_state='leased'")"
token="$(q -c "SELECT delivery_lease_token FROM wishlist_alert_events WHERE id=$eid")"
test "$(q -c "SELECT omni_wishlist_alert_retry($eid,'$token')->>'state'")" = retry_wait
q -c "UPDATE wishlist_alert_events SET delivery_next_at=now()-interval '1 second' WHERE id=$eid" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = ready
token="$(q -c "SELECT delivery_lease_token FROM wishlist_alert_events WHERE id=$eid")"
test "$(q -c "SELECT omni_wishlist_alert_begin($eid,'$token','$u')->>'state'")" = started
q -c "UPDATE wishlist_alert_events SET delivery_lease_until=now()-interval '1 second' WHERE id=$eid" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = needs_review
test "$(q -c "SELECT delivery_ambiguous FROM wishlist_alert_events WHERE id=$eid")" = 1
test "$(q -c "SELECT count(*) FROM wishlist_alert_log WHERE status='ambiguous'")" = 1
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = idle
test "$(q -c "SELECT omni_wishlist_alert_health()->'alertsByType'->>'back_in_stock'")" = 1
if q -c "SELECT omni_wishlist_alert_health()" | grep -q '@example.invalid';then exit 1;fi
# Policy and quiet-hour deferrals release the lease without burning retry budget.
q -c "UPDATE promo_delivery_reservations SET reserved_at=now()-interval '2 days'; UPDATE products SET price_cents=800 WHERE id='$p'" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = ready
eid="$(q -c "SELECT id FROM wishlist_alert_events WHERE delivery_state='leased'")"
token="$(q -c "SELECT delivery_lease_token FROM wishlist_alert_events WHERE id=$eid")"
q -c "UPDATE omni_wishlist_alert_policy SET enabled=false" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_begin($eid,'$token','$u')->>'state'")" = disabled
test "$(q -c "SELECT delivery_failures||':'||delivery_state FROM wishlist_alert_events WHERE id=$eid")" = 0:queued
q -c "UPDATE omni_wishlist_alert_policy SET enabled=true" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = ready
token="$(q -c "SELECT delivery_lease_token FROM wishlist_alert_events WHERE id=$eid")"
q -c "SELECT pg_get_functiondef('omni_wishlist_alert_begin(bigint,uuid,uuid)'::regprocedure)" | sed "s/t=time '12:00';/t=time '23:00';/g" > "$tmp/night.sql"
q -f "$tmp/night.sql" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_begin($eid,'$token','$u')->>'state'")" = quiet_hours
test "$(q -c "SELECT delivery_failures||':'||delivery_state FROM wishlist_alert_events WHERE id=$eid")" = 0:retry_wait
q -f "$tmp/fn.sql" >/dev/null
q -c "UPDATE wishlist_alert_events SET delivery_next_at=now()-interval '1 second' WHERE id=$eid" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = ready
token="$(q -c "SELECT delivery_lease_token FROM wishlist_alert_events WHERE id=$eid")"
q -c "UPDATE marketing_email_consent SET opted_in=false,unsubscribed_at=now() WHERE user_id='$u'" >/dev/null
test "$(q -c "SELECT omni_wishlist_alert_begin($eid,'$token','$u')->>'state'")" = skipped
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = skipped
test "$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")" = completed
q -c "UPDATE marketing_email_consent SET opted_in=true,unsubscribed_at=NULL WHERE user_id='$u'; UPDATE products SET price_cents=700 WHERE id='$p'" >/dev/null
# A post-selection lease-write fault rolls back and records bounded retry.
q <<'SQL'
CREATE FUNCTION fixture_fail_lease() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.delivery_state='leased' THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END $$;
CREATE TRIGGER fixture_fail_lease BEFORE UPDATE ON wishlist_alert_events FOR EACH ROW EXECUTE FUNCTION fixture_fail_lease();
SQL
for attempt in 1 2 3;do
 state="$(q -c "SELECT omni_wishlist_alert_claim()->>'state'")"
 if ((attempt<3));then test "$state" = retry_wait;else test "$state" = dead_letter;fi
 q -c "UPDATE wishlist_alert_events SET delivery_next_at=now()-interval '1 second' WHERE delivery_state='retry_wait'" >/dev/null
done
test "$(q -c "SELECT count(*) FROM wishlist_alert_events WHERE delivery_state='dead_letter' AND delivery_lease_token IS NULL AND delivery_failures=3")" = 1
q -c "DROP TRIGGER fixture_fail_lease ON wishlist_alert_events" >/dev/null

echo 'PASS native wishlist delivery: actual original queue, derived-stock producer, legacy quarantine, ACL, clock gate, default-deny preferences, two-session claim, stale offer, shared promo cap, provider fixture receipt/replay, bounded retry, ambiguity reconciliation, sanitized health.'
