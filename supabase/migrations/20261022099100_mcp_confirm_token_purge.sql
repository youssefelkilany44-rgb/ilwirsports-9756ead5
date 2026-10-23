-- 022 / Phase C re-review — purge spent MCP confirm-token nonces.
-- Kept out of 20261022099000 on purpose: that file creates the ledger and must never delete.
-- Forward-only. Idempotent (re-creates the job by name). Rows touched: only nonces older than a day.
SET lock_timeout = '8s';

-- Phase C re-review: tokens expire after 15 minutes, so a spent nonce older than a day can
-- never be replayed. Purge daily at 04:20 MYT (20:20 UTC). DELETE, never TRUNCATE (no page
-- reads this table, but the law is the law); re-creating by name keeps this idempotent.
-- Skips with a notice where pg_cron is absent (preview / PGlite).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron not installed; mcp confirm-token purge not scheduled';
    RETURN;
  END IF;
  PERFORM cron.unschedule('ilwir-purge-mcp-confirm-tokens')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ilwir-purge-mcp-confirm-tokens');
  PERFORM cron.schedule('ilwir-purge-mcp-confirm-tokens', '20 20 * * *',
    $cron$DELETE FROM public.mcp_confirm_token_uses WHERE used_at < now() - interval '1 day'$cron$);
END $$;
