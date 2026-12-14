-- R178: one row per failed membership checkout create.
--
-- Why: a create that dies between the POST and the resolve leaves an intent in
-- in_progress and a provider object with no local record of it. That happened on
-- 2026-12-14 (intent c3b5fb81, provider object a3750da4) and there was no audit row
-- anywhere to say which failure it was, so an hour went into guessing.
--
-- Deliberately narrow: the intent, the error code, our provider reference and the mode.
-- No request body, no card data, no customer fields.

create table if not exists public.membership_checkout_failures (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  intent_id uuid,
  error_code text not null,
  provider_reference text,
  payment_mode text
);

create index if not exists membership_checkout_failures_created_at_idx
  on public.membership_checkout_failures (created_at desc);

create index if not exists membership_checkout_failures_reference_idx
  on public.membership_checkout_failures (provider_reference);

alter table public.membership_checkout_failures enable row level security;

-- No policies on purpose: anon and authenticated have no access. The server writes and
-- reads this with the service role, which bypasses RLS.

comment on table public.membership_checkout_failures is
  'One row per failed membership checkout create: intent, error code, provider reference, mode. Written best-effort; never affects the request outcome.';
