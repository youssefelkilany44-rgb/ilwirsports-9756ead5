#!/usr/bin/env bash
# Disposable local PostgreSQL regression for the exact existing reward balance RPC.
# No production URL, credentials, migrations or persistent data.
set -euo pipefail
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
cd "$(dirname "$0")/.."
test "$(psql -X -v ON_ERROR_STOP=1 -At -d postgres -c 'SELECT inet_server_addr() IS NULL')" = t
db="omni_mcp_reward_${BASHPID}_$(date +%s)"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
q(){ psql -X -v ON_ERROR_STOP=1 -At -d "$db" "$@"; }
q <<'SQL' >/dev/null
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role')
  THEN RAISE EXCEPTION 'Required isolated-test roles absent'; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.reward_points_ledger(user_id uuid NOT NULL,delta integer NOT NULL);
CREATE VIEW public.reward_points_balance WITH (security_invoker=true) AS SELECT user_id,sum(delta) balance FROM public.reward_points_ledger GROUP BY user_id;
ALTER TABLE public.reward_points_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON public.reward_points_ledger FOR SELECT TO authenticated USING (user_id=auth.uid());
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT ON public.reward_points_ledger TO authenticated;
GRANT SELECT ON public.reward_points_balance TO authenticated,anon;
INSERT INTO public.reward_points_ledger SELECT '11111111-1111-4111-8111-111111111111',2 FROM generate_series(1,1501);
INSERT INTO public.reward_points_ledger VALUES ('11111111-1111-4111-8111-111111111111',-7),('22222222-2222-4222-8222-222222222222',100);
SQL
q -f supabase/migrations/20261124224000_omnicommerce_reward_balance_reconcile.sql >/dev/null
test "$(q -c "SET ROLE authenticated; SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111'; SELECT public.get_my_reward_points_balance()" | tail -1)" = 2995
test "$(q -c "SET ROLE authenticated; SET request.jwt.claim.sub='22222222-2222-4222-8222-222222222222'; SELECT public.get_my_reward_points_balance()" | tail -1)" = 100
test "$(q -c "SET ROLE authenticated; SELECT public.get_my_reward_points_balance()" | tail -1)" = 0
test "$(q -c "SELECT has_function_privilege('anon','public.get_my_reward_points_balance()','EXECUTE')")" = f
test "$(q -c "SELECT has_table_privilege('authenticated','public.reward_points_balance','SELECT')")" = f
test "$(q -c "SELECT has_table_privilege('service_role','public.reward_points_balance','SELECT')" )" = f
# Preserve the historical integer RPC contract: overflow must fail, never clamp
# or fabricate a balance. The production preflight found zero current overflows.
q -c "INSERT INTO public.reward_points_ledger VALUES ('33333333-3333-4333-8333-333333333333',2147483647),('33333333-3333-4333-8333-333333333333',1)" >/dev/null
q <<'SQL' >/dev/null
SET ROLE authenticated;
SET request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
DO $$ BEGIN
  PERFORM public.get_my_reward_points_balance();
  RAISE EXCEPTION 'overflow returned a fabricated balance';
EXCEPTION WHEN numeric_value_out_of_range THEN NULL;
END $$;
SQL
echo 'PASS canonical reward RPC: >1000 ledger rows, negative delta, two owners, missing subject, anonymous denial, private view denial'
