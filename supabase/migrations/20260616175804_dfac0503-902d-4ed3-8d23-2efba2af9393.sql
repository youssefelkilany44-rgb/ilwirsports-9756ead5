
-- Add 'expired' to the status enum (additive).
ALTER TYPE public.membership_status ADD VALUE IF NOT EXISTS 'expired';
