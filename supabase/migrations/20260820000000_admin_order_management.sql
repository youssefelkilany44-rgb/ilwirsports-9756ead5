-- Migration: Admin Order Management
-- 1. Add refund_requested to order_status enum (if not already present)
-- 2. Create order_notes table for internal admin notes

-- ── 1. Fix refund_requested enum ──────────────────────────────────────────────
-- The enum value 'refund_requested' was in the admin UI but never added to the DB.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'order_status' AND e.enumlabel = 'refund_requested'
  ) THEN
    ALTER TYPE order_status ADD VALUE 'refund_requested';
  END IF;
END
$$;

-- ── 2. order_notes table ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS order_notes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id   uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  author_id  uuid NOT NULL REFERENCES auth.users(id),
  author_name text NOT NULL DEFAULT '',
  body       text NOT NULL,
  is_internal boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE order_notes ENABLE ROW LEVEL SECURITY;

-- Admin / store_manager can read/write all notes
DROP POLICY IF EXISTS "order notes admin all" ON order_notes;
CREATE POLICY "order notes admin all" ON order_notes
  FOR ALL TO authenticated
  USING (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'store_manager')
  )
  WITH CHECK (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'store_manager')
  );

-- Customer can read non-internal notes on their own orders
DROP POLICY IF EXISTS "order notes customer read own" ON order_notes;
CREATE POLICY "order notes customer read own" ON order_notes
  FOR SELECT TO authenticated
  USING (
    is_internal = false
    AND EXISTS (
      SELECT 1 FROM orders
      WHERE orders.id = order_notes.order_id
        AND orders.user_id = auth.uid()
    )
  );

CREATE INDEX IF NOT EXISTS idx_order_notes_order_id ON order_notes(order_id);
