-- Spec 036 R173: make the historical email-equality admin bootstrap impossible.
-- The 2026-05 support migration granted admin on auth.users email INSERT/UPDATE
-- without requiring proof that the account controlled that email. A changed
-- address is not an authorization decision. Admin roles must come from a
-- currently authorized staff action through the audited grant flow.
--
-- This intentionally does NOT revoke any existing user's role: identify and
-- review historical grants separately before changing production identities.
-- Safe to reapply; removes only this exact legacy trigger/function.
DROP TRIGGER IF EXISTS support_auto_grant_admin_trg ON auth.users;
DROP FUNCTION IF EXISTS public.support_auto_grant_admin();
