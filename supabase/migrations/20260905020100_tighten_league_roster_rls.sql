-- Migration: 20260905020100_tighten_league_roster_rls.sql
-- Description: Tighten RLS on public.league_team_players to prevent unauthenticated (anon) user ID harvesting.
-- Spec: specs/001-connected-competition-platform/spec.md
-- Band: Agent 2 Admin Lane (...02xxxx)
--
-- PROPOSED ONLY — DO NOT APPLY TO LIVE DATABASE WITHOUT OWNER APPROVAL.
--
-- Context: Migration 20260831050000 previously granted SELECT to anon with USING (true).
-- Although intended to mirror "fixtures readable by signed in", this allowed anonymous visitors
-- to harvest internal user_id UUIDs across all teams and seasons via PostgREST.
--
-- This migration revokes anon access and tightens the read policy strictly to authenticated users.

-- 1. Revoke anon and public grants
REVOKE ALL ON public.league_team_players FROM anon, PUBLIC;

-- 2. Explicit grants for authenticated and service_role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_team_players TO authenticated;
GRANT ALL ON public.league_team_players TO service_role;

-- 3. Replace open read policy with authenticated-only policy
DROP POLICY IF EXISTS "league roster read" ON public.league_team_players;

CREATE POLICY "league roster read"
  ON public.league_team_players
  FOR SELECT
  TO authenticated
  USING (true);

-- Negative control:
-- - SELECT from public.league_team_players as anon: returns 42501 (permission denied) or empty set.
-- - SELECT from public.league_team_players as authenticated: succeeds for signed-in league participants.
