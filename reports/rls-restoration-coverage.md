# RLS Restoration — Policy Coverage Report

Generated from `pg_policies` after the `rls_restore_*` migration. ✓ = at least
one policy of that command exists on the table (admin/owner/etc). FOR ALL
covers SELECT/INSERT/UPDATE/DELETE.

| Table | SELECT | INSERT | UPDATE | DELETE | FOR ALL | Total policies |
|---|---|---|---|---|---|---|
| admin_invites | ✓ |   |   |   | ✓ | 2 |
| client_errors | ✓ | ✓ |   |   |   | 3 |
| discount_codes | ✓ |   |   |   | ✓ | 3 |
| dm_messages | ✓ | ✓ | ✓ | ✓ |   | 6 |
| dm_reads | ✓ | ✓ | ✓ |   |   | 6 |
| dm_threads | ✓ | ✓ | ✓ |   |   | 5 |
| email_send_log | ✓ | ✓ | ✓ |   |   | 4 |
| email_send_state | ✓ |   |   |   | ✓ | 2 |
| email_unsubscribe_tokens | ✓ | ✓ | ✓ |   |   | 3 |
| notification_deliveries | ✓ |   | ✓ |   |   | 4 |
| order_items | ✓ | ✓ |   |   | ✓ | 4 |
| orders | ✓ | ✓ |   |   | ✓ | 4 |
| participant_payments | ✓ | ✓ | ✓ |   | ✓ | 7 |
| payment_audit_logs | ✓ |   |   |   | ✓ | 2 |
| payment_message_reports | ✓ |   |   |   | ✓ | 4 |
| payment_messages | ✓ | ✓ | ✓ |   | ✓ | 6 |
| payment_refund_events | ✓ |   |   |   | ✓ | 2 |
| payment_scan_analytics | ✓ | ✓ |   |   |   | 2 |
| payments | ✓ |   |   |   | ✓ | 4 |
| profiles_private | ✓ | ✓ | ✓ |   |   | 5 |
| support_messages | ✓ | ✓ |   |   |   | 4 |
| support_threads | ✓ | ✓ | ✓ |   | ✓ | 4 |
| user_roles | ✓ | ✓ |   | ✓ | ✓ | 6 |
| user_suspensions | ✓ |   |   |   | ✓ | 3 |

All 24 tables in the restoration set now have ≥ 1 policy. Zero-policy guard
in `.github/workflows/rls-audit-cloud.yml` is set to `FAIL_ON_REGRESSION=true`
so any regression fails the PR build.
