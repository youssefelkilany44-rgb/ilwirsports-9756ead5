-- 015 T020 — Digital fulfilment: assets, entitlements, download audit (FR-C01/FR-C02).
--
-- Forward-only, idempotent. Adds three tables (product_digital_assets,
-- product_entitlements, product_download_events), the PRIVATE bucket `store-digital`
-- with NO anon/authenticated object policy, and two SECURITY DEFINER RPCs:
--   * grant_product_entitlements_for_order(_order_id)   — called from a NEW trigger
--     on the same paid transition that calls activate_xp_boosts_for_order
--     (20260708195642). That applied file is NOT edited.
--   * revoke_product_entitlements_for_order(_order_id, _reason) — called from a NEW
--     trigger on the order status change to 'refunded' (the same statement
--     settle_order_refund(20260926102000) issues: UPDATE public.orders SET
--     status='refunded'), so the refund path is hooked without editing it.
--
-- The entitlement source is durable payment/claim truth only (Principle VIII):
-- a row carries EITHER order_item_id (paid line) OR free_claim_id (free-claim rail,
-- table added by the later 20261003102000); exactly one, never both, never neither.
-- RLS: entitlements owner-SELECT only; download events admin-SELECT only; assets
-- staff-SELECT only. No client INSERT/UPDATE/DELETE anywhere.
--
-- Column discovery in the harness is via pg_attribute on regclass (never
-- information_schema by table_name) because auth.sessions shadows `sessions`.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1) product_digital_assets — one private object per product version.
CREATE TABLE IF NOT EXISTS public.product_digital_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  -- Object key inside the private `store-digital` bucket (never a public URL).
  storage_path text NOT NULL,
  filename text NOT NULL,
  mime text,
  bytes bigint CHECK (bytes IS NULL OR bytes >= 0),
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  is_current boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- At most ONE is_current asset per product (a replacement flips the old one off).
CREATE UNIQUE INDEX IF NOT EXISTS product_digital_assets_current_uniq
  ON public.product_digital_assets (product_id) WHERE is_current;

CREATE INDEX IF NOT EXISTS product_digital_assets_product_idx
  ON public.product_digital_assets (product_id, version DESC);

-- 2) product_entitlements — the buyer's durable right to download.
CREATE TABLE IF NOT EXISTS public.product_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  -- Exactly one source column is set. order_item_id / free_claim_id are plain uuid
  -- (no FK): order_items may be pruned and free_claims does not exist until
  -- migration 20261003102000. The UNIQUE constraints below ARE the idempotency keys, so a
  -- replayed paid transition / replayed claim can never double-grant.
  order_item_id uuid,
  free_claim_id uuid,
  user_id uuid,
  -- Guest orders store the holder as a salted-free SHA-256 of the lowercased email.
  email_hash text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  downloads_used int NOT NULL DEFAULT 0 CHECK (downloads_used >= 0),
  revoked_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_entitlements_source_chk
    CHECK ((order_item_id IS NOT NULL) <> (free_claim_id IS NOT NULL)),
  CONSTRAINT product_entitlements_order_item_key UNIQUE (order_item_id),
  CONSTRAINT product_entitlements_free_claim_key UNIQUE (free_claim_id)
);

CREATE INDEX IF NOT EXISTS product_entitlements_user_idx
  ON public.product_entitlements (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS product_entitlements_order_idx
  ON public.product_entitlements (order_id);
CREATE INDEX IF NOT EXISTS product_entitlements_email_hash_idx
  ON public.product_entitlements (email_hash) WHERE email_hash IS NOT NULL;

-- 3) product_download_events — audit of every download attempt.
CREATE TABLE IF NOT EXISTS public.product_download_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entitlement_id uuid NOT NULL REFERENCES public.product_entitlements(id) ON DELETE CASCADE,
  user_id uuid,
  allowed boolean NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_download_events_entitlement_idx
  ON public.product_download_events (entitlement_id, created_at DESC);

-- 4) RLS + grants. No client writes; only service_role writes.
ALTER TABLE public.product_digital_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_download_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.product_digital_assets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.product_entitlements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.product_download_events FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.product_digital_assets TO authenticated;
GRANT SELECT ON public.product_entitlements TO authenticated;
GRANT SELECT ON public.product_download_events TO authenticated;

GRANT ALL ON public.product_digital_assets TO service_role;
GRANT ALL ON public.product_entitlements TO service_role;
GRANT ALL ON public.product_download_events TO service_role;

-- Entitlements: the holder reads their own rows only (user_id = auth.uid()).
DROP POLICY IF EXISTS "product_entitlements owner read" ON public.product_entitlements;
CREATE POLICY "product_entitlements owner read" ON public.product_entitlements
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Download events: admins only.
DROP POLICY IF EXISTS "product_download_events admin read" ON public.product_download_events;
CREATE POLICY "product_download_events admin read" ON public.product_download_events
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Assets: staff only (admin / super_admin / moderator / store_manager / tournament_manager).
DROP POLICY IF EXISTS "product_digital_assets staff read" ON public.product_digital_assets;
CREATE POLICY "product_digital_assets staff read" ON public.product_digital_assets
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

-- 5) Private storage bucket. NO policy is created for anon/authenticated: the bucket
-- is reachable ONLY through a signed URL minted server-side (service_role, 600 s).
INSERT INTO storage.buckets (id, name, public)
VALUES ('store-digital', 'store-digital', false)
ON CONFLICT (id) DO NOTHING;

UPDATE storage.buckets SET public = false WHERE id = 'store-digital';

-- 6) Grant: one ACTIVE entitlement per digital line of a PAID order.
--
-- A line is digital when its RESOLVED delivery method is `download`: the capability
-- override column `delivery_method` wins; the kind default (`digital_download` →
-- `download`) is the fallback. This mirrors resolveCapabilities() in
-- src/lib/product-capabilities.ts, where deliveryMethod drives "delivers download".
CREATE OR REPLACE FUNCTION public.grant_product_entitlements_for_order(_order_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  _user_id uuid;
  _email_hash text;
  _row RECORD;
  _granted integer := 0;
BEGIN
  SELECT o.user_id,
         CASE
           WHEN o.user_id IS NULL AND o.guest_email IS NOT NULL
             THEN encode(sha256(convert_to(lower(btrim(o.guest_email)), 'UTF8')), 'hex')
           ELSE NULL
         END
    INTO _user_id, _email_hash
    FROM public.orders o
   WHERE o.id = _order_id
     AND o.status = 'paid';

  -- Not a paid order: nothing to grant (idempotent, never raises).
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  FOR _row IN
    SELECT oi.id AS order_item_id, pv.product_id
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      JOIN public.products p ON p.id = pv.product_id
     WHERE oi.order_id = _order_id
       AND COALESCE(
             p.delivery_method,
             CASE WHEN p.product_kind = 'digital_download' THEN 'download' ELSE 'shipping' END
           ) = 'download'
  LOOP
    INSERT INTO public.product_entitlements
      (product_id, order_id, order_item_id, user_id, email_hash, status, downloads_used)
    VALUES
      (_row.product_id, _order_id, _row.order_item_id, _user_id, _email_hash, 'active', 0)
    ON CONFLICT (order_item_id) DO NOTHING;

    IF FOUND THEN
      _granted := _granted + 1;
    END IF;
  END LOOP;

  RETURN _granted;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_product_entitlements_for_order(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_product_entitlements_for_order(uuid) TO service_role;

-- 6b) New trigger on the SAME paid transition as activate_xp_boosts_for_order.
-- 20260708195642 is an applied file and is never edited; this is the forward file.
CREATE OR REPLACE FUNCTION public.orders_grant_product_entitlements()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.status = 'paid' AND (OLD.status IS DISTINCT FROM 'paid') THEN
    PERFORM public.grant_product_entitlements_for_order(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.orders_grant_product_entitlements() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_grant_product_entitlements ON public.orders;
CREATE TRIGGER orders_grant_product_entitlements
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_grant_product_entitlements();

-- 7) Revoke on refund. Hooked by a NEW trigger on the order status change to
-- 'refunded' — the exact statement settle_order_refund issues — so no applied
-- migration is edited. Idempotent: only active rows change; a second call is a no-op.
CREATE OR REPLACE FUNCTION public.revoke_product_entitlements_for_order(_order_id uuid, _reason text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  _revoked integer;
BEGIN
  UPDATE public.product_entitlements
     SET status = 'revoked',
         revoked_reason = COALESCE(NULLIF(btrim(_reason), ''), 'refund')
   WHERE order_id = _order_id
     AND status = 'active';

  GET DIAGNOSTICS _revoked = ROW_COUNT;
  RETURN _revoked;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_product_entitlements_for_order(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_product_entitlements_for_order(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.orders_revoke_product_entitlements()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.status = 'refunded' AND (OLD.status IS DISTINCT FROM 'refunded') THEN
    PERFORM public.revoke_product_entitlements_for_order(NEW.id, 'refunded');
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.orders_revoke_product_entitlements() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_revoke_product_entitlements ON public.orders;
CREATE TRIGGER orders_revoke_product_entitlements
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_revoke_product_entitlements();

COMMENT ON TABLE public.product_digital_assets IS
  'Private digital deliverables. Object key lives in the private `store-digital` bucket; the bucket has NO anon/authenticated policy and is reached only via a server-minted signed URL.';
COMMENT ON TABLE public.product_entitlements IS
  'Durable right to download a digital product. Created only by grant_product_entitlements_for_order / claim_free_product; owner-select RLS; no client writes.';
COMMENT ON TABLE public.product_download_events IS
  'Audit of every download attempt (allowed + reason). Admin-select only.';

NOTIFY pgrst, 'reload schema';

COMMIT;
