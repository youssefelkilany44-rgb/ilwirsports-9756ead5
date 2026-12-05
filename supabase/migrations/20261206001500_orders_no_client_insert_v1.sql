-- Orders are created only by server code (service_role) or SECURITY DEFINER
-- RPCs. The old "Users create own orders" policy let any signed-in user insert
-- an order with a forged status (paid/delivered) and total. No client path
-- inserts orders, so remove the policy and the table privilege.
DROP POLICY IF EXISTS "Users create own orders" ON public.orders;
DROP POLICY IF EXISTS "orders insert own" ON public.orders;
REVOKE INSERT ON public.orders FROM authenticated, anon;
