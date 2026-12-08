-- LES: anon SELECT grant on les_shipping_rates (2026-12-09, applied via Lovable
-- SQL editor). The PDP Delivery section is read by anonymous storefront
-- visitors; 20261209030000_les_grants.sql granted authenticated+service_role
-- only, and 20261209050000 added the anon RLS policy - the GRANT was missing,
-- so the anon read failed with permission denied and the section hid itself.
GRANT SELECT ON public.les_shipping_rates TO anon;
