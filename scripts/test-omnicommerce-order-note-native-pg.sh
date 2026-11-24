#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD
db="omni_order_note_qa_$$"
tmp=$(mktemp -d)
cleanup(){ dropdb --if-exists "$db" >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
createdb "$db"
q(){ psql -X -v ON_ERROR_STOP=1 -qAt -d "$db" "$@"; }
q <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
CREATE TYPE app_role AS ENUM ('admin','super_admin','store_manager','player');
CREATE TABLE user_roles(user_id uuid,role app_role);
CREATE FUNCTION has_role(u uuid,r app_role) RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=u AND role=r) $$;
CREATE TABLE orders(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id));
CREATE TABLE order_notes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,author_id uuid NOT NULL REFERENCES auth.users(id),author_name text NOT NULL DEFAULT '',body text NOT NULL,is_internal boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid,action text,entity text,entity_id uuid,after jsonb,idempotency_key text UNIQUE);
ALTER TABLE order_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "order notes admin all" ON order_notes FOR ALL TO authenticated USING(has_role(auth.uid(),'admin') OR has_role(auth.uid(),'store_manager'));
CREATE POLICY "order notes customer read own" ON order_notes FOR SELECT TO authenticated USING(NOT is_internal AND EXISTS(SELECT 1 FROM orders WHERE orders.id=order_notes.order_id AND orders.user_id=auth.uid()));
GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
GRANT SELECT ON orders TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON order_notes TO authenticated;
GRANT ALL ON order_notes TO service_role;
SQL
q -f docs/agentic/omnicommerce/order-note-authority-candidate.sql >/dev/null
a=00000000-0000-4000-8000-000000000001
u=00000000-0000-4000-8000-000000000002
v=00000000-0000-4000-8000-000000000003
o=00000000-0000-4000-8000-000000000004
p=00000000-0000-4000-8000-000000000005
n=00000000-0000-4000-8000-000000000006
m=00000000-0000-4000-8000-000000000007
s="SET ROLE service_role; SET request.jwt.claim.role='service_role';"
q -c "INSERT INTO auth.users VALUES('$a'),('$u'),('$v'); INSERT INTO user_roles VALUES('$a','store_manager'); INSERT INTO orders VALUES('$o','$u'),('$p','$v');"
call(){ printf "SELECT append_merchant_order_note_v1('%s','%s','%s','%s',%s);" "$1" "$2" "$3" "$4" "$5"; }
deny(){ if q -c "$1" >"$tmp/denied" 2>&1; then echo "unexpected success"; exit 1; fi; grep -q "$2" "$tmp/denied"; }
q -c "$s $(call "$a" "$o" "$n" 'internal secret note' true)" | grep -q '"replayed": false'
q -c "$s $(call "$a" "$o" "$n" 'internal secret note' true)" | grep -q '"replayed": true'
[[ "$(q -c "SELECT count(*) FROM store_audit_log")" = 1 ]]
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE after::text LIKE '%internal secret%'")" = 0 ]]
echo 'PASS exact note replay and metadata-only audit'
deny "$s $(call "$a" "$o" "$n" 'changed' true)" ORDER_NOTE_IDEMPOTENCY_CONFLICT
deny "$s $(call "$a" "$p" "$n" 'internal secret note' true)" ORDER_NOTE_IDEMPOTENCY_CONFLICT
deny "$s $(call "$a" "$o" "$n" 'internal secret note' false)" ORDER_NOTE_IDEMPOTENCY_CONFLICT
deny "$s $(call "$u" "$o" "$m" 'forged' true)" ORDER_NOTE_FORBIDDEN
deny "SET ROLE authenticated; $(call "$a" "$o" "$m" 'forged' true)" 'permission denied'
deny "SET ROLE service_role; SET request.jwt.claim.role='authenticated'; $(call "$a" "$o" "$m" 'forged' true)" ORDER_NOTE_FORBIDDEN
deny "$s $(call "$a" "$o" "$m" '   ' true)" ORDER_NOTE_INVALID
echo 'PASS forged actor, changed request, visibility and blank input rejected'
deny "SET ROLE authenticated; SET request.jwt.claim.sub='$a'; INSERT INTO order_notes(order_id,author_id,body) VALUES('$o','$a','bypass');" 'permission denied'
deny "$s UPDATE order_notes SET is_internal=false WHERE id='$n';" 'permission denied'
deny "$s DELETE FROM order_notes WHERE id='$n';" 'permission denied'
echo 'PASS direct write ACL blocked'
q -c "$s $(call "$a" "$o" "$m" 'public note' false)" >/dev/null
[[ "$(q -c "SET ROLE authenticated; SET request.jwt.claim.sub='$u'; SELECT count(*) FROM order_notes")" = 1 ]]
[[ "$(q -c "SET ROLE authenticated; SET request.jwt.claim.sub='$v'; SELECT count(*) FROM order_notes")" = 0 ]]
[[ "$(q -c "SET ROLE authenticated; SET request.jwt.claim.sub='$a'; SELECT count(*) FROM order_notes")" = 2 ]]
[[ "$(q -c "SELECT author_name FROM order_notes WHERE id='$m'")" = "ILWIR staff" ]]
echo 'PASS customer own public read only; staff read retained'
r=00000000-0000-4000-8000-000000000008
q -c "ALTER TABLE store_audit_log ADD CONSTRAINT test_audit_fail CHECK (after->>'note_id'<>'$r');"
deny "$s $(call "$a" "$o" "$r" 'rollback note' true)" test_audit_fail
[[ "$(q -c "SELECT count(*) FROM order_notes WHERE id='$r'")" = 0 ]]
echo 'PASS audit failure rolls back note'
q -c "ALTER TABLE store_audit_log DROP CONSTRAINT test_audit_fail;"
q -c "BEGIN; $s $(call "$a" "$o" "$r" 'concurrent note' true) SELECT pg_sleep(2); COMMIT;" >"$tmp/first" & x=$!
sleep .4
q -c "$s $(call "$a" "$o" "$r" 'concurrent note' true)" >"$tmp/second" & y=$!
wait "$x"; wait "$y"
grep -q '"replayed": false' "$tmp/first"; grep -q '"replayed": true' "$tmp/second"
[[ "$(q -c "SELECT count(*) FROM store_audit_log WHERE idempotency_key='order-note:v1:$r'")" = 1 ]]
echo 'PASS concurrent retries produce exactly one note and receipt'
