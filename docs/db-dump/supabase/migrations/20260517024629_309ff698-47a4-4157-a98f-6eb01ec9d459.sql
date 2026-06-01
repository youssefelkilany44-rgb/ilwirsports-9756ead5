ALTER TABLE public.sponsors
  ADD COLUMN IF NOT EXISTS tagline text,
  ADD COLUMN IF NOT EXISTS glow_color text;

ALTER TABLE public.sponsors
  ADD CONSTRAINT sponsors_glow_color_hex_chk
  CHECK (glow_color IS NULL OR glow_color ~* '^#([0-9a-f]{6}|[0-9a-f]{8})$');

ALTER TABLE public.sponsors
  ADD CONSTRAINT sponsors_tagline_len_chk
  CHECK (tagline IS NULL OR char_length(tagline) <= 140);