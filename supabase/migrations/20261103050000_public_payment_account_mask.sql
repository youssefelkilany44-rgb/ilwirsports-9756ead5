-- Prevent raw bank-account digits from entering the anonymous/realtime payment
-- projection. The private settings row remains authoritative for admins.
-- Preserve the existing M4 sync trigger and readiness calculation.
SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.mask_public_payment_account_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_account text := btrim(coalesce(NEW.duitnow_account_number, ''));
BEGIN
  IF v_account = '' THEN
    NEW.duitnow_account_number := NULL;
  ELSE
    -- Even a four-digit account must not reveal every digit publicly.
    NEW.duitnow_account_number := '****';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.mask_public_payment_account_number() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER mask_public_payment_account_number
  BEFORE INSERT OR UPDATE OF duitnow_account_number ON public.public_payment_methods
  FOR EACH ROW EXECUTE FUNCTION public.mask_public_payment_account_number();

-- Sanitize any earlier projected value without changing the private setting.
UPDATE public.public_payment_methods
SET duitnow_account_number = duitnow_account_number
WHERE duitnow_account_number IS NOT NULL;

ALTER TABLE public.public_payment_methods
  ADD CONSTRAINT public_payment_account_masked CHECK (
    duitnow_account_number IS NULL OR duitnow_account_number = '****'
  );
