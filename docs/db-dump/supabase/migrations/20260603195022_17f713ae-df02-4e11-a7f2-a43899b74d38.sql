
-- Phase 1: Make venue discovery global by default
ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS ecosystem text,
  ADD COLUMN IF NOT EXISTS region text,
  ADD COLUMN IF NOT EXISTS neighborhood text;

-- Normalize country code to lowercase ISO 3166-1 alpha-2 and drop the MY default
ALTER TABLE public.venues ALTER COLUMN country DROP DEFAULT;
ALTER TABLE public.venues ALTER COLUMN country DROP NOT NULL;
UPDATE public.venues SET country = lower(country) WHERE country IS NOT NULL AND country <> lower(country);

-- Helpful indexes for cascade discovery
CREATE INDEX IF NOT EXISTS idx_venues_country_city ON public.venues (country, city);
CREATE INDEX IF NOT EXISTS idx_venues_ecosystem ON public.venues (ecosystem);
CREATE INDEX IF NOT EXISTS idx_venues_neighborhood ON public.venues (neighborhood);
CREATE INDEX IF NOT EXISTS idx_venues_geo ON public.venues (lat, lng);

-- Map known country codes to ecosystems (extendable; no allow-list elsewhere in code)
UPDATE public.venues SET ecosystem = CASE
  WHEN lower(country) IN ('my','sg','id','th','vn','ph','bn','kh','la','mm','tl') THEN 'sea'
  WHEN lower(country) IN ('jp','kr','cn','tw','hk','mo','mn') THEN 'apac'
  WHEN lower(country) IN ('in','pk','bd','lk','np','bt','mv') THEN 'sasia'
  WHEN lower(country) IN ('au','nz','fj','pg') THEN 'oceania'
  WHEN lower(country) IN ('ae','sa','qa','kw','om','bh','jo','lb','iq','ir','il','ps','sy','ye','tr') THEN 'mena'
  WHEN lower(country) IN ('eg','ma','dz','tn','ly','sd','ng','ke','za','gh','et','ug','tz','sn','ci') THEN 'africa'
  WHEN lower(country) IN ('us','ca','mx') THEN 'na'
  WHEN lower(country) IN ('br','ar','cl','co','pe','uy','py','bo','ve','ec','cr','pa','do','gt','hn','sv','ni','cu','jm','tt','bs') THEN 'latam'
  WHEN lower(country) IN ('gb','ie','fr','de','es','it','pt','nl','be','lu','ch','at','dk','se','no','fi','is','pl','cz','sk','hu','ro','bg','gr','hr','si','rs','ba','mk','al','me','xk','ee','lv','lt','ua','by','md','ru','mt','cy') THEN 'europe'
  ELSE 'global'
END
WHERE ecosystem IS NULL;

-- Trigger to keep ecosystem in sync when country changes / on insert
CREATE OR REPLACE FUNCTION public.tg_venues_set_ecosystem()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.country IS NOT NULL THEN
    NEW.country := lower(NEW.country);
  END IF;
  IF NEW.ecosystem IS NULL OR (TG_OP = 'UPDATE' AND NEW.country IS DISTINCT FROM OLD.country) THEN
    NEW.ecosystem := CASE
      WHEN NEW.country IN ('my','sg','id','th','vn','ph','bn','kh','la','mm','tl') THEN 'sea'
      WHEN NEW.country IN ('jp','kr','cn','tw','hk','mo','mn') THEN 'apac'
      WHEN NEW.country IN ('in','pk','bd','lk','np','bt','mv') THEN 'sasia'
      WHEN NEW.country IN ('au','nz','fj','pg') THEN 'oceania'
      WHEN NEW.country IN ('ae','sa','qa','kw','om','bh','jo','lb','iq','ir','il','ps','sy','ye','tr') THEN 'mena'
      WHEN NEW.country IN ('eg','ma','dz','tn','ly','sd','ng','ke','za','gh','et','ug','tz','sn','ci') THEN 'africa'
      WHEN NEW.country IN ('us','ca','mx') THEN 'na'
      WHEN NEW.country IN ('br','ar','cl','co','pe','uy','py','bo','ve','ec','cr','pa','do','gt','hn','sv','ni','cu','jm','tt','bs') THEN 'latam'
      WHEN NEW.country IN ('gb','ie','fr','de','es','it','pt','nl','be','lu','ch','at','dk','se','no','fi','is','pl','cz','sk','hu','ro','bg','gr','hr','si','rs','ba','mk','al','me','xk','ee','lv','lt','ua','by','md','ru','mt','cy') THEN 'europe'
      ELSE 'global'
    END;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_venues_set_ecosystem ON public.venues;
CREATE TRIGGER trg_venues_set_ecosystem
  BEFORE INSERT OR UPDATE OF country ON public.venues
  FOR EACH ROW EXECUTE FUNCTION public.tg_venues_set_ecosystem();
