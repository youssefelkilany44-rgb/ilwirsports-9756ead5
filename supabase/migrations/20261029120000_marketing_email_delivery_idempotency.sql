-- 023 T27 — one marketing email per (campaign, user), enforced by the database.
--
-- The campaign ledger `marketing_email_deliveries` shipped in 20261026130300 with
-- only a non-unique index on (campaign_id, status). Nothing stopped the same
-- campaign from being sent to the same person twice, and a check-then-insert in
-- application code loses that race under any concurrency.
--
-- `failed` is deliberately excluded from the index: a failed row delivered
-- nothing, so a retry must be allowed to claim the slot again. `suppressed` is
-- included: the provider refused that recipient (bounce/complaint), and retrying
-- a suppressed address is exactly what a sender must not do.
--
-- Forward-only and idempotent. No table, policy or grant changes: the table is
-- already service_role-only, and this index adds no readable surface.
SET lock_timeout = '8s';

CREATE UNIQUE INDEX IF NOT EXISTS marketing_email_deliveries_campaign_user_live_idx
  ON public.marketing_email_deliveries (campaign_id, user_id)
  WHERE status IN ('queued', 'sent', 'suppressed');

COMMENT ON INDEX public.marketing_email_deliveries_campaign_user_live_idx IS
  '023 T27: at most one live marketing delivery per campaign and user. Failed rows are retryable and excluded.';
