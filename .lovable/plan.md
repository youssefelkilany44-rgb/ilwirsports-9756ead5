# ILWIR Admin System Restructure

## Goals
- Keep the app community-driven: any signed-in user can create clubs, sessions, tournaments, upload media, invite users — no approval queues.
- Move all admin-only tooling behind a hidden `/admin/login` route with a separate dark-emerald admin shell.
- Expand admin role responsibilities: moderation, reports, sponsors, store, payments, analytics, featured content, announcements.
- Do NOT touch the public `/login` UI or add any admin links there.

## Audit of current state (no changes needed)
Verified that user-facing creation is already self-service via RLS:
- `clubs` insert: `owner_id = auth.uid()` ✓
- `sessions` insert: `host_id = auth.uid()` ✓
- `tournaments` insert: `created_by = auth.uid()` (club admin if club_id) ✓
- `gallery_albums` / `gallery_items` / `club_announcements` / `club_members` self-service ✓
- No approval queues exist. Server fns (`createClub`, `sessions.functions`, `tournaments.functions`) just insert.

Existing admin surface:
- `/admin/payments` (manual DuitNow review)
- `/admin/qr` (DuitNow QR upload)
- `admin.functions.ts` with `assertAdmin` via `user_roles` table.
- Roles enum currently: `admin`, `moderator`, `user` (per `has_role` function).

## What to build

### 1. Database migration (roles + moderation)
- Extend `app_role` enum: add `super_admin`, `store_manager`, `tournament_manager` (keep `admin`, `moderator`, `user`).
- New table `reports`:
  - `id, reporter_id, target_type` (enum: `user|club|session|tournament|product|message|gallery_item`), `target_id uuid, reason text, details text, status` (enum: `open|reviewing|resolved|dismissed`), `resolved_by, resolution_note, created_at, updated_at`.
  - RLS: insert by any auth user (reporter_id = auth.uid()); read/update by moderator/admin/super_admin.
- New table `user_suspensions`: `user_id, reason, suspended_by, suspended_at, expires_at (nullable for permanent), lifted_at`. RLS: admin/super_admin manage; user can read own.
- Extend `sponsors` table: add `description text`, `banner_url text`, `featured boolean default false`, `sort_order int default 0`, `homepage_visible boolean default true`. RLS already admin-write.
- Add `featured` flags: `clubs.featured boolean`, `tournaments.featured boolean`, `sessions.featured boolean` — admin-only update via new RLS policy.
- New helper SQL fn `is_staff(_uid uuid)` returning true for `admin|super_admin|moderator|store_manager|tournament_manager`. Used in policies.
- `notifications` broadcast: SECURITY DEFINER fn `admin_broadcast_notification(_title, _body, _link)` — only callable when `has_role(auth.uid(),'admin')`.

### 2. Hidden admin auth route (`/admin/login`)
- New route `src/routes/admin.login.tsx` (file already namespaced under `admin.*`):
  - Dark emerald themed standalone screen, no link from public nav.
  - Email/password + Google OAuth (`supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: '/admin' } })`).
  - After sign-in, server-fn `verifyStaffAccess` checks the user has any staff role; if not, sign out and show "Access denied".
- Public `/login` is NOT modified.

### 3. Admin layout + guard
- New layout route `src/routes/admin.tsx` (or `_admin.tsx` pathless layout) with:
  - `beforeLoad`: hydrate session via `supabase.auth.getUser()`, then call server fn `getStaffRole`; redirect to `/admin/login` if missing.
  - Renders dark-emerald sidebar + `<Outlet />`.
  - Sidebar items conditional on role: Dashboard, Moderation, Reports, Users, Sponsors, Store, Orders, Payments, Featured, Announcements, Analytics, QR.

### 4. Admin pages (new routes under `src/routes/admin.*`)
- `admin.index.tsx` — overview cards: open reports, pending payments, today's orders, active users, new clubs/sessions (last 7d).
- `admin.reports.tsx` — list/filter reports, take action (dismiss/resolve, remove content, suspend user).
- `admin.users.tsx` — search users, view profile, suspend/ban/lift, assign roles (super_admin only).
- `admin.sponsors.tsx` — full CRUD: name, description, logo, banner, website, tier, featured toggle, sort order, homepage visibility, active. Drag-to-reorder optional.
- `admin.store.tsx` — products list + create/edit (title, slug, price, currency, club, active), variants (size/color/stock/sku), images.
- `admin.orders.tsx` — orders table with status filter, update status (`paid|fulfilled|shipped|delivered|cancelled|refunded`), shipping notes; inserts notification to user on change.
- `admin.payments.tsx` — keep existing manual DuitNow review.
- `admin.featured.tsx` — toggle featured flag on clubs/tournaments/sessions.
- `admin.announcements.tsx` — broadcast notification to all users (calls `admin_broadcast_notification`).
- `admin.analytics.tsx` — counts: DAU, signups, sessions/day, GMV, top clubs, prayer-streak opt-ins.
- `admin.qr.tsx` — already exists, keep.

### 5. Server functions (`src/lib/admin.functions.ts` extended)
All gated by `requireSupabaseAuth` + role check:
- `getStaffRole()` → returns highest staff role or null.
- `listReports({status})`, `resolveReport({id, action, note})`.
- `listUsers({search})`, `setUserRole({user_id, role})` (super_admin only), `suspendUser({user_id, reason, expires_at})`, `liftSuspension({user_id})`.
- Sponsors: `listSponsors`, `upsertSponsor`, `deleteSponsor`, `getSponsorUploadUrl` (logo+banner via `store-assets` bucket).
- Store: `upsertProduct`, `deleteProduct`, `upsertVariant`, `deleteVariant`, `addProductImage`, `removeProductImage`.
- Orders: `listOrders`, `updateOrderStatus`.
- Featured: `setFeatured({type, id, value})`.
- `broadcastAnnouncement({title, body, link})`.
- `getAdminAnalytics()`.

User-facing report submission: `reportContent({target_type, target_id, reason, details})` — available to any auth user, used from cards/messages via a "Report" menu item (small UI addition only, not touching login).

### 6. Frontend report entry points (minimal additions, non-login)
- Add a tiny `Report` menu item to: club page header, session detail page header, product detail, gallery item, chat message long-press. Submits via `reportContent`.

### 7. Security
- All admin server fns: `requireSupabaseAuth` + explicit role assertion (`assertStaff` / `assertAdmin` / `assertSuperAdmin`).
- RLS policies enforce role checks server-side too — middleware is defense-in-depth.
- `/admin/*` routes guarded by `beforeLoad` hitting `getStaffRole`; failure → redirect `/admin/login`.
- `/admin/login` shows generic "Access denied" on non-staff (no enumeration).
- Suspended users: trigger / RLS check on inserts (sessions/clubs/messages) blocks them — add `is_suspended(uid)` SQL fn and reference in policies for `clubs/sessions/tournaments/club_announcements/session_chat_messages` insert.

### 8. Out of scope (explicitly NOT doing)
- No changes to `/login`, `/onboarding`, signup flow.
- No approval queues for clubs/sessions/tournaments.
- No new gating of normal user actions beyond suspension enforcement.

## Technical notes
```text
src/routes/
  admin.login.tsx        (new, public-but-hidden)
  admin.tsx              (new layout + beforeLoad staff guard + sidebar)
  admin.index.tsx        (new dashboard)
  admin.reports.tsx      (new)
  admin.users.tsx        (new)
  admin.sponsors.tsx     (new)
  admin.store.tsx        (new)
  admin.orders.tsx       (new)
  admin.featured.tsx     (new)
  admin.announcements.tsx(new)
  admin.analytics.tsx    (new)
  admin.payments.tsx     (keep)
  admin.qr.tsx           (keep)

src/lib/
  admin.functions.ts     (extend with all staff server fns)
  reports.functions.ts   (new — public reportContent)
```

Migration order: enum extend → tables (reports, user_suspensions) → column adds (sponsors, featured flags) → helper fns (`is_staff`, `is_suspended`, `admin_broadcast_notification`) → RLS policies → indexes.

## Deliverable
A community-driven app where signed-in users self-serve all creation flows untouched, plus a fully separate hidden admin console at `/admin/login` covering moderation, reports, users, sponsors, store, orders, payments, featured content, announcements, and analytics — with role-aware sidebar and server-enforced guards.
