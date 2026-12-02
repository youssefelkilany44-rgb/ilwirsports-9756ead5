-- R167: Store Product Reviews (+10 XP idempotent, moderation, admin replies, helpful votes, realtime) + Cron URL/Schedule fixes
-- Forward-only, additive, zero TRUNCATE, preserves all service_role-only RPC boundaries.

SET lock_timeout = '8s';

-- 1. Extend public.reviews with moderation, verification, reply & helpfulness columns
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_kind text NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'visible',
  ADD COLUMN IF NOT EXISTS admin_reply text,
  ADD COLUMN IF NOT EXISTS admin_reply_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS replied_at timestamptz,
  ADD COLUMN IF NOT EXISTS helpful_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS moderation_reason text,
  ADD COLUMN IF NOT EXISTS moderated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_verified_kind_check'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_verified_kind_check
      CHECK (verified_kind IN ('paid', 'free_claim'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_status_check'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_status_check
      CHECK (status IN ('visible', 'pending', 'hidden'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_reviews_product_status_created
  ON public.reviews (product_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reviews_user_product
  ON public.reviews (user_id, product_id);

-- Ensure anon + authenticated can read visible non-PII reviews (and owners see their own)
GRANT SELECT ON public.reviews TO anon, authenticated;

DO $$
BEGIN
  DROP POLICY IF EXISTS "reviews read all" ON public.reviews;
  DROP POLICY IF EXISTS "reviews_public_visible_select" ON public.reviews;
  CREATE POLICY "reviews_public_visible_select"
    ON public.reviews
    FOR SELECT
    TO anon, authenticated
    USING (
      status = 'visible'
      OR (auth.uid() IS NOT NULL AND auth.uid() = user_id)
    );
END $$;

-- 2. Helpful votes table + atomic counter trigger
CREATE TABLE IF NOT EXISTS public.reviews_helpful_votes (
  review_id uuid NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, user_id)
);

ALTER TABLE public.reviews_helpful_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reviews_helpful_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reviews_helpful_votes TO anon, authenticated;
GRANT INSERT, DELETE ON public.reviews_helpful_votes TO authenticated;

DO $$
BEGIN
  DROP POLICY IF EXISTS "reviews_helpful_votes_select" ON public.reviews_helpful_votes;
  CREATE POLICY "reviews_helpful_votes_select"
    ON public.reviews_helpful_votes FOR SELECT TO anon, authenticated USING (true);

  DROP POLICY IF EXISTS "reviews_helpful_votes_insert_own" ON public.reviews_helpful_votes;
  CREATE POLICY "reviews_helpful_votes_insert_own"
    ON public.reviews_helpful_votes FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS "reviews_helpful_votes_delete_own" ON public.reviews_helpful_votes;
  CREATE POLICY "reviews_helpful_votes_delete_own"
    ON public.reviews_helpful_votes FOR DELETE TO authenticated
    USING (auth.uid() = user_id);
END $$;

CREATE OR REPLACE FUNCTION public.sync_review_helpful_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_review_id uuid;
BEGIN
  v_review_id := COALESCE(NEW.review_id, OLD.review_id);
  UPDATE public.reviews
  SET helpful_count = (
    SELECT count(*)::integer FROM public.reviews_helpful_votes WHERE review_id = v_review_id
  )
  WHERE id = v_review_id;
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_review_helpful_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_reviews_helpful_count ON public.reviews_helpful_votes;
CREATE TRIGGER trg_reviews_helpful_count
  AFTER INSERT OR DELETE ON public.reviews_helpful_votes
  FOR EACH ROW EXECUTE FUNCTION public.sync_review_helpful_count();

-- 3. Rating-neutral +10 XP on first product review per (user_id, product_id) + customer realtime hint
CREATE OR REPLACE FUNCTION public.xp_on_product_review_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NEW.status IN ('visible', 'pending') THEN
    -- Existing award_xp uses ON CONFLICT DO NOTHING with xp_events_dedupe_idx
    -- so each (user_id, product_id) awards +10 XP at most once regardless of edits.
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

DROP TRIGGER IF EXISTS product_review_award_xp ON public.reviews;
CREATE TRIGGER product_review_award_xp
  AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.xp_on_product_review_created();

-- 4. Publish public.reviews to supabase_realtime so PDP & /orders stay in sync live
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'reviews'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.reviews;
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 5. Fix stale sweep-pending-orders cron URL & activate wishlist-alerts + product-review-reminders crons
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('sweep-pending-orders');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    PERFORM cron.schedule(
      'sweep-pending-orders',
      '*/10 * * * *',
      $cron$
      SELECT net.http_post(
        url := 'https://ilwirsports.app/api/public/hooks/sweep-pending-orders',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
        ),
        body := '{}'::jsonb
      );
      $cron$
    );

    BEGIN
      PERFORM cron.unschedule('wishlist-alerts');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    PERFORM cron.schedule(
      'wishlist-alerts',
      '*/15 * * * *',
      $cron$
      SELECT net.http_post(
        url := 'https://ilwirsports.app/api/public/hooks/wishlist-alerts',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
        ),
        body := '{}'::jsonb
      );
      $cron$
    );

    BEGIN
      PERFORM cron.unschedule('product-review-reminders');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    PERFORM cron.schedule(
      'product-review-reminders',
      '0 * * * *',
      $cron$
      SELECT net.http_post(
        url := 'https://ilwirsports.app/api/public/hooks/product-review-reminders',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
        ),
        body := '{}'::jsonb
      );
      $cron$
    );
  END IF;
END $$;
