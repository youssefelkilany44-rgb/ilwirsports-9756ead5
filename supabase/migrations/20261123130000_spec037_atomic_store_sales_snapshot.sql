-- Spec037 A17 Agent1: source-only money snapshot. NOT applied to production.
-- Release gates: target 2-session PostgreSQL concurrency, service-role ACL/RLS,
-- provider-capture source reconciliation, migration/rollback approval.
-- A STABLE SQL function reads orders, items, entitlements, payment ledger
-- and refund receipts within ONE statement's MVCC snapshot.
-- Explicit rows=[] if any limit/invalid date: never serialize partial money.
-- Per-order child arrays <=100; global child objects <=10000 (payload guard).
CREATE OR REPLACE FUNCTION public.store_merchandise_sales_snapshot_v1(
  p_from timestamptz,
  p_to timestamptz
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
-- If a future caller is not BYPASSRLS, do NOT silently hide refund or
-- capture ledger rows and report overstated net revenue as complete.
-- PostgreSQL raises "query would be affected by row-level security" instead.
SET row_security = off
AS $$
  WITH params AS (
    SELECT p_from IS NOT NULL AND p_to IS NOT NULL AND p_from < p_to AS valid
  ),
  candidates AS MATERIALIZED (
    SELECT
      o.id, o.created_at, o.status::text AS status,
      o.total_cents, o.subtotal_cents, o.shipping_cents,
      o.currency, o.payment_mode
    FROM public.orders AS o
    WHERE o.created_at >= p_from
      AND o.created_at < p_to
      AND (SELECT valid FROM params)
    ORDER BY o.created_at, o.id
    LIMIT 5001
  ),
  parent_count AS (
    SELECT COUNT(*)::integer AS total FROM candidates
  ),
  child_counts AS MATERIALIZED (
    SELECT
      o.id,
      (SELECT COUNT(*)::integer FROM (
        SELECT 1 FROM public.order_items i WHERE i.order_id = o.id LIMIT 101
      ) bounded) AS item_n,
      (SELECT COUNT(*)::integer FROM (
        SELECT 1 FROM public.order_entitlements e WHERE e.order_id = o.id LIMIT 101
      ) bounded) AS entitlement_n,
      (SELECT COUNT(*)::integer FROM (
        SELECT 1 FROM public.payments p WHERE p.order_id = o.id LIMIT 101
      ) bounded) AS payment_n,
      (SELECT COUNT(*)::integer FROM (
        SELECT 1 FROM public.refund_requests r WHERE r.order_id = o.id LIMIT 101
      ) bounded) AS refund_n
    FROM candidates o
    WHERE (SELECT total FROM parent_count) <= 5000
  ),
  coverage AS (
    SELECT
      COALESCE(BOOL_AND(
        item_n <= 100 AND entitlement_n <= 100
        AND payment_n <= 100 AND refund_n <= 100
      ), true) AS per_order_ok,
      COALESCE(SUM(item_n + entitlement_n + payment_n + refund_n), 0) <= 10000 AS payload_ok
    FROM child_counts
  ),
  -- A refund can be filed under the wrong order_id while its
  -- payment_id points at a captured payment for an in-window order. Detect
  -- that mismatch against the WHOLE ledger, still in this MVCC statement;
  -- otherwise a confirmed partial refund could disappear from net sales.
  -- Scan the refund ledger once, not in a per-order correlated full scan.
  cross_refund_order_conflicts AS MATERIALIZED (
    SELECT DISTINCT capture.order_id
    FROM public.refund_requests AS mismatch
    JOIN public.payments AS capture ON capture.id = mismatch.payment_id
    JOIN candidates AS window_order ON window_order.id = capture.order_id
    WHERE mismatch.order_id IS DISTINCT FROM capture.order_id
  ),
  snap AS MATERIALIZED (
    SELECT
      o.id, o.created_at, o.status, o.total_cents, o.subtotal_cents,
      o.shipping_cents, o.currency, o.payment_mode,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'variant_id', i.variant_id,
            'product_id', pv.product_id,
            'product_title', i.product_title,
            'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents
          ) ORDER BY i.id
        )
        FROM (
          SELECT id, variant_id, product_title, quantity, unit_price_cents
          FROM public.order_items
          WHERE order_id = o.id
          ORDER BY id LIMIT 100
        ) AS i
        LEFT JOIN public.product_variants pv ON pv.id = i.variant_id
      ), '[]'::jsonb) AS order_items,
      c.item_n AS order_item_count,
      c.entitlement_n AS entitlement_count,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', p.id, 'order_id', p.order_id,
            'status', p.status::text, 'amount_cents', p.amount_cents,
            'currency', p.currency, 'provider', p.provider::text,
            'provider_ref', p.provider_ref, 'created_at', p.created_at,
            'provider_ref_global_count', CASE WHEN p.provider_ref IS NULL THEN 0 ELSE (
              SELECT COUNT(*)::integer FROM (
                SELECT 1 FROM public.payments global_p
                WHERE global_p.provider = p.provider
                  AND btrim(global_p.provider_ref, E' \t\n\r') = btrim(p.provider_ref, E' \t\n\r')
                LIMIT 2
              ) provider_refs
            ) END
          ) ORDER BY p.id
        )
        FROM (
          SELECT id, order_id, status, amount_cents, currency,
                 provider, provider_ref, created_at
          FROM public.payments
          WHERE order_id = o.id
          ORDER BY id LIMIT 100
        ) AS p
      ), '[]'::jsonb) AS payment_rows,
      c.payment_n AS payment_count,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', r.id, 'order_id', r.order_id,
            'status', r.status, 'amount_cents', r.amount_cents,
            'provider_ref', r.provider_ref,
            'payment_id', r.payment_id, 'rail_id', r.rail_id,
            'provider_ref_global_count', CASE WHEN r.provider_ref IS NULL THEN 0 ELSE (
              SELECT COUNT(*)::integer FROM (
                SELECT 1 FROM public.refund_requests global_r
                WHERE btrim(global_r.rail_id, E' \t\n\r') = btrim(r.rail_id, E' \t\n\r')
                  AND btrim(global_r.provider_ref, E' \t\n\r') = btrim(r.provider_ref, E' \t\n\r')
                LIMIT 2
              ) refund_refs
            ) END
          ) ORDER BY r.id
        )
        FROM (
          SELECT id, order_id, status, amount_cents, provider_ref,
                 payment_id, rail_id
          FROM public.refund_requests
          WHERE order_id = o.id
          ORDER BY id LIMIT 100
        ) AS r
      ), '[]'::jsonb) AS refund_rows,
      c.refund_n AS refund_count,
      EXISTS (
        SELECT 1 FROM cross_refund_order_conflicts AS anomaly
        WHERE anomaly.order_id = o.id
      ) AS refund_cross_order_conflict
    FROM candidates o
    JOIN child_counts c ON c.id = o.id
    WHERE (SELECT valid FROM params)
      AND (SELECT total FROM parent_count) <= 5000
      AND (SELECT per_order_ok FROM coverage)
      AND (SELECT payload_ok FROM coverage)
  )
  SELECT jsonb_build_object(
    'version', 1,
    'statement_at', statement_timestamp(),
    'complete',
      (SELECT valid FROM params)
      AND (SELECT total FROM parent_count) <= 5000
      AND (SELECT per_order_ok FROM coverage)
      AND (SELECT payload_ok FROM coverage),
    'rows',
      COALESCE(
        (SELECT jsonb_agg(to_jsonb(w) ORDER BY w.created_at, w.id) FROM snap w),
        '[]'::jsonb
      )
  )
$$;

-- PostgreSQL CREATE OR REPLACE preserves an existing function's proacl.
-- If an older snapshot implementation was installed with EXECUTE granted to
-- any role (including a custom reporting role), a PUBLIC/anon/authenticated
-- REVOKE alone leaves that old grant alive. Revoke ALL explicit grantees other
-- than the function owner, then grant the single approved service role.
-- CRITICAL: Agent 5 must run this DDL + ACL cleanup inside ONE transaction
-- with <=8s lock_timeout; otherwise a newly created function can briefly have
-- default PUBLIC execute privilege. Do not apply during traffic without the
-- approved pg_stat_activity and migration-history preflight.
DO $spec037_acl$
DECLARE
  target_grantee_oid oid;
BEGIN
  -- ACL grantee OID 0 means the special PUBLIC pseudo-grantee. A real
  -- PostgreSQL role may itself be quoted as "PUBLIC"; branching on its
  -- DISPLAY NAME would confuse the two and silently retain access.
  FOR target_grantee_oid IN
    SELECT DISTINCT acl.grantee
    FROM pg_catalog.pg_proc AS fn
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      COALESCE(fn.proacl, pg_catalog.acldefault('f', fn.proowner))
    ) AS acl
    WHERE fn.oid = 'public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)'::pg_catalog.regprocedure
      AND acl.privilege_type = 'EXECUTE'
      AND acl.grantee <> fn.proowner
  LOOP
    -- If a stale role held EXECUTE WITH GRANT OPTION and delegated to another
    -- role, PostgreSQL's default RESTRICT revoke fails with 'dependent
    -- privileges exist' and rolls back the entire DDL. CASCADE removes only
    -- dependent function grants, not the function or unrelated objects.
    IF target_grantee_oid = 0 THEN
      REVOKE ALL ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
        FROM PUBLIC CASCADE;
    ELSE
      EXECUTE pg_catalog.format(
        'REVOKE ALL ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz) FROM %I CASCADE',
        pg_catalog.pg_get_userbyid(target_grantee_oid)
      );
    END IF;
  END LOOP;
END
$spec037_acl$;
REVOKE ALL ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
  TO service_role;

COMMENT ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
IS 'Spec037 Agent1 source-only one-statement order/line/entitlement/payment/refund snapshot; payload bounded; provider settlement reconciliation required before GMV.';
