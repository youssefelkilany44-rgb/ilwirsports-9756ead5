-- Grant table privileges for the LES tables. The creating migration relied on
-- default privileges, which did not cover these tables; admin shipping page
-- failed with "permission denied for table les_shipping_rates".

GRANT SELECT, INSERT, UPDATE, DELETE ON public.les_shipping_rates TO authenticated;
GRANT ALL ON public.les_shipping_rates TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.les_store_settings TO authenticated;
GRANT ALL ON public.les_store_settings TO service_role;
