-- Spec037 A17 / PR #176 follow-up: one-statement, privacy-minimal Store sales snapshot.
-- CODE-ONLY DRAFT. Do not install on production without owner-approved migration
-- lock plan, database role review, concurrent-session test and rollback check.
--
-- PostgreSQL STABLE SQL functions use the caller statement's MVCC snapshot.
-- Orders, merchandise lines and entitlement existence are therefore read
-- as of the SAME statement, unlike separate PostgREST order/HEAD calls.
-- SECURITY INVOKER is deliberate: only service_role receives EXECUTE;
-- no staff/client RPC can bypass storeSalesReport's application role guard.
CREATE OR REPLACE FUNCTION public.store_merchandise_sales_snapshot_v1(
  p_from timestamptz,
  p_to timestamptz
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH windowed AS MATERIALIZED (
    SELECT
      o.id,
      o.created_at,
      o.status::text AS status,
      o.total_cents,
      o.currency,
      o.payment_mode,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'product_title', i.product_title,
            'quantity', i.quantity,
            'unit_price_cents', i.unit_price_cents
          ) ORDER BY i.id
        )
        FROM public.order_items AS i
        WHERE i.order_id = o.id
      ), '[]'::jsonb) AS order_items,
      (
        SELECT COUNT(*)::integer
        FROM public.order_entitlements AS ent
        WHERE ent.order_id = o.id
      ) AS entitlement_count
    FROM public.orders AS o
    WHERE o.status::text IN ('paid','packed','shipped','delivered')
      AND o.created_at >= p_from
      AND o.created_at <= p_to
      AND p_from IS NOT NULL AND p_to IS NOT NULL
      AND p_from <= p_to
    ORDER BY o.created_at, o.id
    LIMIT 5001
  )
  SELECT jsonb_build_object(
    'version', 1,
    'statement_at', statement_timestamp(),
    'complete', COUNT(*) <= 5000,
    'rows', COALESCE(
      jsonb_agg(to_jsonb(w) ORDER BY w.created_at, w.id),
      '[]'::jsonb
    )
  )
  FROM windowed AS w
$$;

-- PostgreSQL defaults function EXECUTE to PUBLIC. Revoke it explicitly
-- and only permit the server-side service_role; no anon/authenticated.
REVOKE ALL ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
  TO service_role;

COMMENT ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
IS 'Spec037 code-only staged, read-only merchant order snapshot. Staff authorization belongs to server guard; service_role invocation only; not proof of captured settlement.';
