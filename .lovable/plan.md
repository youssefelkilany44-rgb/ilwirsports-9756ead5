
## Scope

Audit (`psql` against `pg_class` + `pg_policies`) returned **23** tables — not 81 — with `relrowsecurity = true` and zero policies. All other RLS-enabled public tables already have policies and are out of scope. One migration file, no table drops, no `DISABLE RLS`, no `USING (true)` on sensitive tables.

Helper functions available (verified): `public.has_role(uuid, app_role)`, `public.is_session_participant(uuid, uuid)`, `public.is_session_host(uuid, uuid)`.

## Classification (23 tables)

**A. Admin-only (full access via `has_role(auth.uid(),'admin')`, no client read/write):**
admin_invites, attendance_audit_log, discount_codes, feature_flag_history, notification_campaigns, payment_audit_logs, payment_message_reports*, payment_refund_events, scan_audit_log, session_change_log, session_email_dispatches, session_qr_scan_attempts, store_audit_log, store_versions, user_suspensions, verification_events

*`payment_message_reports` also gets owner SELECT for `reporter_id`.

**B. Owner SELECT + admin ALL (writes via server functions / service_role):**
- `payments` — owner = `user_id`
- `invite_short_codes` — owner = `created_by`
- `share_referral_joins` — owner = `sharer_user_id` OR `joined_user_id`
- `session_qr_nonces` — owner = `user_id` (SELECT own only; issuance via service_role)

**C. Public catalog (published rows) + admin ALL:**
- `store_collections` — anon/auth SELECT where `status='published'`
- `store_homepage_sections` — anon/auth SELECT where `status='published'`

**D. Service-role only (no policies — default-deny for anon/authenticated by design):**
- `app_secrets` — intentionally zero policies. Access only via service_role / SECURITY DEFINER functions. No GRANT to anon/authenticated. The audit will continue to list it; that is correct and we document it in the migration comment.

## Guardrails honored
- No `DISABLE ROW LEVEL SECURITY`.
- No `USING (true)` on any payments / orders / messages / support / roles / private table.
- No `DROP TABLE` or `CREATE TABLE` — policies only.
- Admin role gate uses existing `public.has_role(auth.uid(),'admin')`.
- Owner writes only on `payments` / financial tables go through existing server functions (no client INSERT policy added).

## Full SQL (single migration)

```sql
-- Baseline RLS policies for 23 RLS-enabled tables with zero policies.
-- NOTE: app_secrets intentionally has no policies; access is service_role only.

-- =========================================================
-- A. Admin-only tables (full access for admins, nothing for clients)
-- =========================================================
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'admin_invites','attendance_audit_log','discount_codes','feature_flag_history',
    'notification_campaigns','payment_audit_logs','payment_refund_events',
    'scan_audit_log','session_change_log','session_email_dispatches',
    'session_qr_scan_attempts','store_audit_log','store_versions',
    'user_suspensions','verification_events'
  ]
  LOOP
    EXECUTE format($f$
      CREATE POLICY "admin_all" ON public.%I
      FOR ALL TO authenticated
      USING (public.has_role(auth.uid(),'admin'::app_role))
      WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));
    $f$, t);
  END LOOP;
END $$;

-- payment_message_reports: admin all + reporter SELECT own
CREATE POLICY "admin_all" ON public.payment_message_reports
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "reporter_select_own" ON public.payment_message_reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid());

-- =========================================================
-- B. Owner SELECT + admin ALL
-- =========================================================

-- payments: owner SELECT only; INSERT/UPDATE via server functions (service_role)
CREATE POLICY "owner_select" ON public.payments
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY "admin_all" ON public.payments
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- invite_short_codes
CREATE POLICY "owner_select" ON public.invite_short_codes
  FOR SELECT TO authenticated
  USING (created_by = auth.uid());
CREATE POLICY "admin_all" ON public.invite_short_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- share_referral_joins
CREATE POLICY "participant_select" ON public.share_referral_joins
  FOR SELECT TO authenticated
  USING (sharer_user_id = auth.uid() OR joined_user_id = auth.uid());
CREATE POLICY "admin_all" ON public.share_referral_joins
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- session_qr_nonces: owner SELECT only; nonce issuance via service_role
CREATE POLICY "owner_select" ON public.session_qr_nonces
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY "admin_all" ON public.session_qr_nonces
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- =========================================================
-- C. Public catalog (published rows readable by anon + authenticated)
-- =========================================================
CREATE POLICY "public_read_published" ON public.store_collections
  FOR SELECT TO anon, authenticated
  USING (status = 'published');
CREATE POLICY "admin_all" ON public.store_collections
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

CREATE POLICY "public_read_published" ON public.store_homepage_sections
  FOR SELECT TO anon, authenticated
  USING (status = 'published');
CREATE POLICY "admin_all" ON public.store_homepage_sections
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

-- =========================================================
-- D. app_secrets: intentionally no policies (service_role only).
-- Default-deny for anon/authenticated is the desired posture.
-- =========================================================
COMMENT ON TABLE public.app_secrets IS
  'Service-role access only. RLS enabled with zero policies by design; no client role may read or write.';
```

## Step 0d — GitHub secrets for `db-access-guard.yml`

The workflow already exists; it just needs repo secrets. Required (Repo → Settings → Secrets and variables → Actions):

- `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` — Lovable Cloud DB connection (read-only pooler user recommended)
- `DATABASE_URL` — `postgresql://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require`
- Optional notification: `SLACK_DB_ACCESS_GUARD_WEBHOOK`, `MAIL_SERVER` / `MAIL_PORT` / `MAIL_USERNAME` / `MAIL_PASSWORD` / `MAIL_FROM` / `DB_ACCESS_GUARD_NOTIFY_TO`

**Lovable Cloud constraint:** the service-role key and DB password are not retrievable from this sandbox. You must paste these yourself in GitHub. Once set, the workflow runs on every PR touching `supabase/migrations/**` and blocks regressions.

## Post-migration verification (I will run and paste full output)

```
node scripts/audit-db-rls-grants.mjs --out=db-audit-results
npm run audit:db-access      || node scripts/audit-db-rls-grants.mjs
npm run verify:data-access   || node scripts/verify-db-role-access.mjs
```

Expected: zero-policy table count drops from 23 → 1 (`app_secrets`, explicitly documented).

## Risks & rollback
- Risk: an admin UI that previously read a no-policy table via a service-role server fn keeps working; a client component that bypassed policies will now correctly be denied — flag any 401/403 after deploy and route the read through a server fn.
- Rollback: single migration → drop the created policies in a follow-up migration (table-by-table `DROP POLICY ... ON ...`). No schema change, fully reversible.

**Awaiting your approval before I apply the migration.**
