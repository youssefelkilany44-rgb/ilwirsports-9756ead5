
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS slug_updated_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS sessions_slug_unique
  ON public.sessions (lower(slug))
  WHERE slug IS NOT NULL;

ALTER TABLE public.sessions
  DROP CONSTRAINT IF EXISTS sessions_slug_format_chk;
ALTER TABLE public.sessions
  ADD CONSTRAINT sessions_slug_format_chk
  CHECK (slug IS NULL OR slug ~ '^[a-z0-9]([a-z0-9-]{1,46})[a-z0-9]$');

CREATE TABLE IF NOT EXISTS public.reserved_slugs (
  slug text PRIMARY KEY,
  reason text NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.reserved_slugs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "reserved_slugs readable to all" ON public.reserved_slugs;
CREATE POLICY "reserved_slugs readable to all"
  ON public.reserved_slugs FOR SELECT
  USING (true);

INSERT INTO public.reserved_slugs(slug, reason) VALUES
  ('admin','system'),('api','system'),('app','system'),('auth','system'),
  ('cart','system'),('checkout','system'),('clubs','system'),('deen','system'),
  ('discover','system'),('elite','system'),('forgot-password','system'),
  ('gallery','system'),('guidelines','system'),('host','system'),
  ('invite','system'),('join','system'),('login','system'),('me','system'),
  ('new','system'),('notifications','system'),('onboarding','system'),
  ('orders','system'),('privacy','system'),('profile','system'),
  ('ref','system'),('reset-password','system'),('rewards','system'),
  ('saved','system'),('session','system'),('sessions','system'),('settings','system'),
  ('share','system'),('store','system'),('support','system'),('terms','system'),
  ('u','system'),('verify','system'),('well-known','system')
ON CONFLICT (slug) DO NOTHING;
