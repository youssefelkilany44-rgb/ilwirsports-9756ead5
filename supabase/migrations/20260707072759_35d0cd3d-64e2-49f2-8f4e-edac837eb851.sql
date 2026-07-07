CREATE TABLE IF NOT EXISTS public.email_send_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_name text NOT NULL,
  recipient_email text,
  reason text NOT NULL,
  offending_value text,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_send_blocks_created_at_idx ON public.email_send_blocks (created_at DESC);
CREATE INDEX IF NOT EXISTS email_send_blocks_reason_idx ON public.email_send_blocks (reason);
GRANT SELECT ON public.email_send_blocks TO authenticated;
GRANT ALL ON public.email_send_blocks TO service_role;
ALTER TABLE public.email_send_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read email blocks" ON public.email_send_blocks FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.wishlist_alert_preview_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('preview','resend')),
  kind text NOT NULL,
  template_name text NOT NULL,
  product_slug text NOT NULL,
  product_url text NOT NULL,
  recipient_email text,
  result text NOT NULL,
  reason text,
  message_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wap_audit_created_at_idx ON public.wishlist_alert_preview_audit (created_at DESC);
GRANT SELECT ON public.wishlist_alert_preview_audit TO authenticated;
GRANT ALL ON public.wishlist_alert_preview_audit TO service_role;
ALTER TABLE public.wishlist_alert_preview_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read wishlist alert preview audit" ON public.wishlist_alert_preview_audit FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));