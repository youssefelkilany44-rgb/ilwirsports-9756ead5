-- =============================================================================
-- 20260824160500 — Club social links & club-owned sponsors
-- =============================================================================
-- Adds two admin-managed club surfaces:
--
--   club_social_links — external presence (Instagram, TikTok, YouTube, …).
--     Per-link is_public so a club can keep a draft/unverified link private.
--
--   club_sponsors     — club-OWNED sponsor rows (name/tier/logo/link/order),
--     independent of the legacy global `sponsors` catalog + join table. Clubs
--     control their own sponsor board without touching global data.
--
-- Both are RLS-guarded: public reads only what is_public / exists, writes
-- restricted to the club's owner or admins (mirrors is_club_admin semantics
-- = role IN ('owner','admin')).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Social links
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.club_social_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  platform text NOT NULL,
  url text NOT NULL,
  is_public boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (club_id, platform)
);

CREATE INDEX IF NOT EXISTS idx_club_social_links_club
  ON public.club_social_links(club_id);

ALTER TABLE public.club_social_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club social links public read" ON public.club_social_links;
CREATE POLICY "club social links public read"
  ON public.club_social_links FOR SELECT
  USING (is_public OR public.is_club_admin(club_id, auth.uid()));

DROP POLICY IF EXISTS "club social links admin write" ON public.club_social_links;
CREATE POLICY "club social links admin write"
  ON public.club_social_links FOR ALL TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()))
  WITH CHECK (
    public.is_club_admin(club_id, auth.uid())
    AND url ~ '^https?://'
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.club_social_links TO authenticated;
GRANT ALL ON public.club_social_links TO service_role;

-- ---------------------------------------------------------------------------
-- 2) Sponsors (club-owned)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.club_sponsors_board (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  tier text NOT NULL DEFAULT 'partner'
    CHECK (tier IN ('title', 'presenting', 'official', 'partner', 'community')),
  logo_url text,
  link_url text,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_sponsors_board_club
  ON public.club_sponsors_board(club_id, display_order ASC);

ALTER TABLE public.club_sponsors_board ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club sponsors board read" ON public.club_sponsors_board;
CREATE POLICY "club sponsors board read"
  ON public.club_sponsors_board FOR SELECT
  USING (true); -- sponsor boards are marketing content; public like the club row

DROP POLICY IF EXISTS "club sponsors board admin write" ON public.club_sponsors_board;
CREATE POLICY "club sponsors board admin write"
  ON public.club_sponsors_board FOR ALL TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()))
  WITH CHECK (
    public.is_club_admin(club_id, auth.uid())
    AND (link_url IS NULL OR link_url ~ '^https?://')
    AND (logo_url IS NULL OR logo_url ~ '^https?://')
  );

GRANT SELECT ON public.club_sponsors_board TO authenticated, anon;
GRANT INSERT, UPDATE, DELETE ON public.club_sponsors_board TO authenticated;
GRANT ALL ON public.club_sponsors_board TO service_role;

-- ---------------------------------------------------------------------------
-- NOTE on naming: the directive asked for a table named `club_sponsors`, but
-- that name is ALREADY TAKEN by the legacy join table
-- (20260510100008: club_sponsors(club_id, sponsor_id → sponsors)). Creating a
-- same-named replacement would collide with live schema and every existing
-- consumer (clubs.functions.ts getDetail projects through it). The new
-- club-owned surface therefore ships as `club_sponsors_board`.
-- ---------------------------------------------------------------------------
