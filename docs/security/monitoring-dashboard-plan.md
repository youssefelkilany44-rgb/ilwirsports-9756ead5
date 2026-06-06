# Security Monitoring & Dashboard Plan (v1 — 2026-06-06)

## Goal
Real-time visibility into auth events, RLS rejections, admin actions, and suspicious access patterns.

## Event Sources
| Source | Table / Log | Retention |
|---|---|---|
| Auth login / logout / refresh failures | `auth_event_log` | 90d |
| Admin actions | `admin_audit_log` | 365d |
| Scan / QR attempts | `session_qr_scan_attempts`, `scan_audit_log` | 90d |
| Payment events | `payment_audit_logs` | 365d |
| Client errors | `client_errors` | 30d |
| Postgres logs (RLS denials) | Supabase log drain | 14d |

## Dashboard Panels (Admin → Security)
1. **Auth health (24h):** sign-ins, failed logins, signups, password resets — line chart.
2. **RLS denials (24h):** count by table, sourced from `pg_stat_statements` + log drain regex `permission denied for table`.
3. **Top failing IPs / users (1h):** from `auth_event_log` where `outcome='fail'` group by `actor`.
4. **Admin actions feed:** live tail of `admin_audit_log` with actor, action, resource.
5. **QR scan anomalies:** users with ≥5 failed scans in 5 min.
6. **Push delivery failures:** `notification_deliveries` where `status='error'`.
7. **Payment alerts:** `payment_audit_logs` flagged suspicious + manual review queue size.

## Implementation Steps
1. Add a `security_dashboard.tsx` admin route (`/_authenticated/admin/security`) gated by `has_role('admin')`.
2. Server fn `getSecurityMetrics` (admin-only) aggregates the above via `supabaseAdmin`.
3. Subscribe to `admin_audit_log` and `auth_event_log` via Supabase Realtime for live tail.
4. Alert rules (cron edge job, every 5 min) inserting into `admin_email_alerts` when thresholds tripped:
   - >20 failed logins/min for one user
   - >50 RLS denials/min globally
   - any service_role usage from non-allowlisted IP
5. Wire alerts to existing email send pipeline.

## Acceptance
- New admin page renders all 7 panels under 1.5s on test data.
- Live tail updates within 2s of a triggering event.
- E2E test: simulate 25 failed logins → alert row appears in `admin_email_alerts`.
