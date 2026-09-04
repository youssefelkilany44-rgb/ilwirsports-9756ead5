-- Migration: 20260905020200_discount_codes_currency.sql
-- Add optional currency column to discount_codes table with safe default 'MYR'

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'discount_codes'
  ) THEN
    ALTER TABLE public.discount_codes 
    ADD COLUMN IF NOT EXISTS currency text DEFAULT 'MYR';
  END IF;
END $$;
