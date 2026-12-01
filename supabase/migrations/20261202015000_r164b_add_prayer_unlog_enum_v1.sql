-- R164b: Add 'prayer_unlog' to public.xp_reason enum (must execute outside a multi-statement
-- transaction block so subsequent migrations can safely evaluate 'prayer_unlog'::public.xp_reason
-- without PostgreSQL SQLSTATE 55P04).
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'prayer_unlog';
