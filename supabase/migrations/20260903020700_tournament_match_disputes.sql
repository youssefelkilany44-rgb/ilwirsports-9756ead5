-- Migration: 20260903020700_tournament_match_disputes.sql
-- Description: Add dispute tracking columns to tournament_matches for competitor submission and staff resolution.
-- Gated: DO NOT APPLY WITHOUT OWNER APPROVAL.

ALTER TABLE public.tournament_matches
ADD COLUMN IF NOT EXISTS dispute_status TEXT NOT NULL DEFAULT 'none'
CHECK (dispute_status IN ('none', 'open', 'resolved')),
ADD COLUMN IF NOT EXISTS dispute_note TEXT,
ADD COLUMN IF NOT EXISTS disputed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS disputed_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS resolution_note TEXT,
ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_tm_dispute_status
ON public.tournament_matches(dispute_status)
WHERE dispute_status = 'open';
