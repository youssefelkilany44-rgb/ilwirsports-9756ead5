-- Lane C (final convergence) — signed-action one-time nonce store.
--
-- *** NOT APPLIED. DESIGN ARTIFACT ONLY — ROOT decides if/when to apply. ***
-- Do NOT run this against production from this lane. No service-role is
-- ever exposed: this table is written ONLY by server code (service role)
-- inside consumeSignedAction(); no client/anon/authenticated grants are
-- created here on purpose.
--
-- Without this table the consume path fails CLOSED (CONFIG error) — the
-- one-tap endpoints degrade to the in-app RSVP path rather than mutating
-- without replay protection.

create table if not exists public.signed_action_consumptions (
  nonce text primary key,
  user_id uuid not null,
  session_id uuid not null,
  allowed_action text not null check (allowed_action in ('rsvp_yes', 'release_spot')),
  consumed_at timestamptz not null default now()
);

-- No RLS grants to anon/authenticated: server-only table.
-- (RLS left untouched so the table stays invisible to PostgREST roles.)
