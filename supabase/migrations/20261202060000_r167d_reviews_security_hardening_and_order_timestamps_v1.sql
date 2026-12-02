-- R167d: Harden public.reviews (revoke client DML/SELECT, zero-PII realtime hint table, sandbox XP guard)
-- + add missing packed_at / shipped_at / delivered_at timestamps on public.orders.
-- Forward-only, additive/hardening only, zero TRUNCATE.

SET lock_timeout = '8s';

-- 1. [F-003] Add missing fulfilment timestamp columns on public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS packed_at timestamptz,
  ADD COLUMN IF NOT EXISTS shipped_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

-- 2. [F-001] & [F-002] Close direct PostgREST client DML & table-wide SELECT on public.reviews
-- All writes go through verified server functions (submitProductReview / moderateAdminProductReview);
-- all public reads go through server-projected queries omitting order_id, admin_reply_by & moderation_reason.
REVOKE ALL ON public.reviews FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  DROP POLICY IF EXISTS "reviews insert own" ON public.reviews;
  DROP POLICY IF EXISTS "reviews update own" ON public.reviews;
  DROP POLICY IF EXISTS "reviews delete own" ON public.reviews;
  DROP POLICY IF EXISTS "reviews read" ON public.reviews;
  DROP POLICY IF EXISTS "reviews read all" ON public.reviews;
  DROP POLICY IF EXISTS "reviews_public_visible_select" ON public.reviews;
END $$;

-- Remove raw public.reviews from supabase_realtime so hidden/internal columns never stream to clients
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'reviews'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.reviews;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 3. Zero-PII public realtime change-hint table for product reviews (product_id + revision only)
CREATE TABLE IF NOT EXISTS public.store_review_change_hints_v1 (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.store_review_change_hints_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_review_change_hints_v1 FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.store_review_change_hints_v1 TO anon, authenticated;

DO $$
BEGIN
  DROP POLICY IF EXISTS "store_review_change_hints_select" ON public.store_review_change_hints_v1;
  CREATE POLICY "store_review_change_hints_select"
    ON public.store_review_change_hints_v1
    FOR SELECT
    TO anon, authenticated
    USING (true);
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'store_review_change_hints_v1'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.store_review_change_hints_v1;
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

CREATE OR REPLACE FUNCTION public.bump_store_review_change_hint()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_product_id uuid;
BEGIN
  v_product_id := COALESCE(NEW.product_id, OLD.product_id);
  IF v_product_id IS NOT NULL THEN
    INSERT INTO public.store_review_change_hints_v1 (product_id, revision, updated_at)
    VALUES (v_product_id, 1, now())
    ON CONFLICT (product_id) DO UPDATE
      SET revision = public.store_review_change_hints_v1.revision + 1,
          updated_at = now();
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.bump_store_review_change_hint() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_reviews_bump_public_hint ON public.reviews;
CREATE TRIGGER trg_reviews_bump_public_hint
  AFTER INSERT OR UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.bump_store_review_change_hint();

-- 4. Guard XP trigger against sandbox-mode orders
CREATE OR REPLACE FUNCTION public.xp_on_product_review_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_sandbox boolean := false;
BEGIN
  IF NEW.order_id IS NOT NULL THEN
    SELECT (payment_mode = 'sandbox') INTO v_is_sandbox
    FROM public.orders
    WHERE id = NEW.order_id;
  END IF;

  IF NEW.user_id IS NOT NULL AND NEW.status IN ('visible', 'pending') AND NOT COALESCE(v_is_sandbox, false) THEN
    PERFORM public.award_xp(
      NEW.user_id,
      10,
      'review_submitted'::public.xp_reason,
      'product_review',
      NEW.product_id,
      jsonb_build_object(
        'product_id', NEW.product_id,
        'verified_kind', NEW.verified_kind,
        'rating_neutral', true
      )
    );

    BEGIN
      INSERT INTO public.store_customer_change_hints_v1 (user_id)
      VALUES (NEW.user_id)
      ON CONFLICT (user_id) DO UPDATE
        SET revision = public.store_customer_change_hints_v1.revision + 1,
            updated_at = now();
    EXCEPTION WHEN undefined_table THEN
      NULL;
    END;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.xp_on_product_review_created() FROM PUBLIC, anon, authenticated;
