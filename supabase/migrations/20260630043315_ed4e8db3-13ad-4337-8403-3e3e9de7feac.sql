
-- Lock down sensitive profile columns from public/cross-user reads.
-- Column-level REVOKE means selecting these columns from anon or authenticated
-- clients will be denied at the privilege layer, regardless of RLS row decision.
-- Server-side reads use supabaseAdmin (service_role), which is unaffected.

REVOKE SELECT (
  phone,
  gender,
  payout_bank_name,
  payout_holder_name,
  payout_bank_account_last4,
  payout_bank_account_encrypted
) ON public.profiles FROM anon, authenticated;

-- Self-access RPC so the owner can still read their own phone in onboarding/settings.
CREATE OR REPLACE FUNCTION public.get_my_phone()
RETURNS TABLE(phone text, phone_verified_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.phone, p.phone_verified_at
  FROM public.profiles p
  WHERE p.id = auth.uid()
$$;

REVOKE ALL ON FUNCTION public.get_my_phone() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_phone() TO authenticated;

-- Self-access RPC for payout fields (used by owner-facing payout settings UI if any).
CREATE OR REPLACE FUNCTION public.get_my_payout_fields()
RETURNS TABLE(
  payout_bank_name text,
  payout_holder_name text,
  payout_bank_account_last4 text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.payout_bank_name, p.payout_holder_name, p.payout_bank_account_last4
  FROM public.profiles p
  WHERE p.id = auth.uid()
$$;

REVOKE ALL ON FUNCTION public.get_my_payout_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_payout_fields() TO authenticated;
