# Admin Hardening & Feature Plan

This is a sizeable plan covering 5 distinct workstreams. I'll group them and confirm before building.

## 1. Admin Role Detection (Source of Truth = DB)

**Server side (single source of truth):**
- Keep `getStaffRole` (server fn) as the only admin determination. It already uses `supabaseAdmin` to read `user_roles` and bypasses any client cache.
- Add `getStaffDiagnostics` server fn returning: `userId`, `email`, `role` (from `user_roles`), `permissions` (from a new `role_permissions` view or derived enum→set map), `lastSyncAt` (server `now()`), `authProvider` (from `auth.users.app_metadata.provider`), `isAdmin` (computed).
- Add `verifyAdminAccess` server fn that returns step-by-step pass/fail: `{ authUserFound, roleRecordFound, permissionRecordFound, emailMatchesAdminList, effectiveIsAdmin }`.
- Log resolution failures to a new `admin_role_audit` table (rows: `user_id`, `email`, `expected_admin`, `resolved_role`, `reason`, `created_at`).

**Client side:**
- Replace any localStorage/sessionStorage role caching. `useAdminRole()` hook calls `getStaffDiagnostics` on mount + on every `supabase.auth.onAuthStateChange` (`SIGNED_IN`, `TOKEN_REFRESHED`, `USER_UPDATED`).
- React Query keyed by `user.id`; staleTime 0 for the role query; invalidate on auth state changes (the root subscriber already calls `queryClient.invalidateQueries()`).
- If `email` ∈ admin allow-list but `role !== admin/super_admin`, surface warning banner and auto-trigger a `router.invalidate()` + `refetch()` once per session.

**Route protection:**
- `/admin/login`, `/admin/forgot-password`, `/admin/reset-password` remain public.
- `/admin` and all other `/admin/*` use a `beforeLoad` that calls a lightweight `requireStaff` server fn (already validated via `requireSupabaseAuth`). Redirect to `/admin/login` on fail.
- Server actions (campaigns, monitoring exports, cron triggers) gate via `requireSupabaseAuth` + role check inside each handler.

## 2. Admin Diagnostics Panel

New route: `/admin/diagnostics` (protected).
- Displays the 7 fields from `getStaffDiagnostics`.
- "Run Access Verification" button → calls `verifyAdminAccess`, renders pass/fail rows with reasons.
- Warning banner when email is in admin list but effective role isn't admin.
- "Force role refresh" button → invalidates the role query and re-runs.
- Recent role-resolution failures table (last 20 from `admin_role_audit`).

## 3. Campaigns Center (CRUD)

On `/admin/campaigns`:
- List + create/edit modal for `notification_campaigns` (existing table assumed; if missing, migration creates it with: `name`, `audience_filter jsonb` (club_id, tournament_id, role, etc.), `template_id`, `scheduled_at`, `status`, `created_by`).
- Audience preview count (server fn computing matching recipient count).
- Schedule via `pg_cron` if `scheduled_at` set; cancel by unscheduling.

## 4. Delivery Monitoring Enhancements

On `/admin/monitoring` (or existing delivery page):
- Filters: club, tournament, chat, store (multi-select).
- Sort by any column.
- CSV export of filtered/deduplicated rows (delivery/open/click/failure counts grouped by template + recipient).
- Reuses `email_send_log` dedup pattern (`DISTINCT ON (message_id)`).

## 5. Deep-Link Tester

On `/admin/deep-link-tester`:
- Enter target path → generates universal link + custom scheme.
- Runs synthetic checks: "installed flow" (custom scheme fallback) vs "non-installed" (universal link → web).
- Per-target pass/fail report with reason strings.
- Covers: club page, tournament, chat, store, profile, post.

## 6. E2E Tests (Playwright)

Extend `e2e/admin-auth.spec.ts`:
- Unauthenticated: `/admin` → `/admin/login` (no `/login` bounce).
- Authenticated non-admin: `/admin` → `/unauthorized`.
- Authenticated admin: `/admin/login` → `/admin` (no loop).
- All `/admin/*` sub-routes (campaigns, monitoring, diagnostics, deep-link-tester) load for admin, redirect for others.
- Cron endpoints (`/api/public/cron/*`) reject without `apikey`, accept with valid one + admin gate.

## Migrations

```sql
-- admin_role_audit
CREATE TABLE public.admin_role_audit (...);
GRANT SELECT, INSERT ON public.admin_role_audit TO authenticated;
GRANT ALL ON public.admin_role_audit TO service_role;
ALTER TABLE public.admin_role_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read audit" ... USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY "System inserts" ... WITH CHECK (true); -- writes only via server fn

-- notification_campaigns (if missing) — similar shape
```

## Files to touch (approx)

- `src/lib/admin.functions.ts` — add diagnostics + verification fns
- `src/lib/admin-audit.functions.ts` (new)
- `src/hooks/useAdminRole.ts` (new, replaces any cached lookups)
- `src/routes/admin.diagnostics.tsx` (new)
- `src/routes/admin.campaigns.tsx` (new/extend)
- `src/routes/admin.monitoring.tsx` (extend)
- `src/routes/admin.deep-link-tester.tsx` (new)
- `src/routes/admin.tsx` — tighten `beforeLoad`
- `e2e/admin-auth.spec.ts` — extend
- 1 migration

## Confirmation needed before I build

1. **Scope size**: this is ~2–3 hours of agent work and many new files. Want me to do **all 5 workstreams** in one go, or **start with #1 + #2 (admin hardening + diagnostics)** and queue the rest?
2. **Admin allow-list source**: store in DB (`admin_allowlist` table) or hardcoded constant (`['youssefelkilany44@gmail.com']`)?
3. **Existing pages**: do `/admin/campaigns`, `/admin/monitoring`, `/admin/deep-link-tester` already exist? If yes I extend; if no I create scaffolds.

Reply with answers (e.g. "all 5, DB allowlist, all new") and I'll execute.
