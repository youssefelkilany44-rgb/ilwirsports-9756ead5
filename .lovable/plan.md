# Staff Lens v1

A toggle that lets staff perform inline admin actions on public pages, without leaving for `/admin`. Modeled on Twitter/Reddit/Discord staff tools.

## Part 1 — Foundation (shared, used everywhere)

**New files**
- `src/hooks/useStaffLens.ts` — reads `localStorage["ilwir.staff_lens"]`; gated by an `isStaff` check (uses existing `has_role` via current session/role context). Returns `false` for non-staff regardless of localStorage. Exposes `{ enabled, isStaff, toggle, actionsTodayCount }`.
- `src/components/staff/StaffLensToggle.tsx` — single switch with a small gold chip; rendered in the main app nav, visible only to staff.
- `src/components/staff/StaffOnly.tsx` — renders children only when `enabled && isStaff`.
- `src/components/staff/StaffChip.tsx` — gold-bordered strip; slots: `actions`, `viewInAdminHref`, `auditTarget={ table, id }` → opens `/admin/audit?target_table=X&target_id=Y`. Uses existing gold token (no hardcode). Reduced-motion-safe first-render pulse.
- `src/components/staff/StaffLensBanner.tsx` — when enabled, thin gold strip at the top of every page: `STAFF LENS · N actions today · open /admin`. Mounted in `src/routes/__root.tsx`.

**Permission helpers**
- `src/hooks/useStaffPermissions.ts` — reads current user role(s); exposes `canChangeTier`, `canSuspend`, `canEditLeague`, `canRefund`, etc. Wraps each inline button: disabled + tooltip if missing.

## Part 2 — 4 surfaces (additive only, reuse existing admin server fns)

**A. User profile — `/u/$handle`**
- Show: email, signup date, last login, tier + expiry, suspended flag (from `profiles_private` / membership).
- Buttons → existing `suspendUser`, membership-admin tier change fn. Confirm dialogs with reason input.

**B. League page — `/leagues/$slug`**
- Show: total entries, revenue, commission split.
- Buttons → `adminUpdateSeason` (price), toggle Featured, `adminCloseSeason`.

**C. Flex match detail — `/flexmatch/$leagueId/$matchId`**
- Buttons: Force-confirm result (reuses `organizerResolveDispute` with auto "staff override" reason); Void match (status='void' + reverse rating/standings).
- New audit actions: `match.force_confirm`, `match.void`. Add to `flex-leagues.functions.ts` or `flex-matches.functions.ts`.

**D. Order/payment confirm page**
- Show: collapsible panel listing all `hitpay_webhook_events` rows for the order.
- Buttons: Issue full refund (HitPay refund API call; else mark `pending_refund`); Replay webhook → `replayHitpayCompletedWebhook`.
- New audit actions: `order.refund_initiated`, `order.webhook_replayed`.

## Part 3 — Polish
- Gold theme token, obsidian bg, subtle one-shot pulse (reduced-motion gated).
- Top staff banner counts the user's audit-log writes for today.
- Every inline button gates on specific permission; tooltip when disabled.

## Server-fn additions (small)
- `voidFlexMatch({ matchId, reason })` in `src/lib/flex-leagues.functions.ts` — admin only, writes audit `match.void`, reverses standings + rating history.
- `forceConfirmFlexMatch({ matchId, reason })` — wraps existing dispute-resolve path, audit `match.force_confirm`.
- `initiateOrderRefund({ orderId, reason })` in `src/lib/store-admin.functions.ts` (or `payments-admin.functions.ts`) — calls HitPay refund or marks `pending_refund`, audit `order.refund_initiated`.
- `listHitpayEventsForOrder({ orderId })` — read-only, admin gated.
- `replayHitpayCompletedWebhook` — already exists per spec; reused as-is. (Verify; if absent, add a thin wrapper that re-invokes the webhook handler with the stored payload, audit `order.webhook_replayed`.)

## Verification (Gatekeeper)
- Lens OFF on `/u/$handle` looks identical to non-staff view.
- Lens ON → admin chip appears; suspend a test user → `/admin/audit` shows `user.suspend`.
- Edit league price → audit `season.price_update`.
- Force-confirm flex match → audit `match.force_confirm` + standings updated.
- Replay webhook → audit `order.webhook_replayed` + event chain visible.
- Non-staff account: zero chips on all 4 surfaces.

## Risks / Rollback
- **Risk**: leaking real email/last-login through SSR if `StaffOnly` is server-rendered. Mitigation: all staff data fetched via authenticated server fn behind `requireSupabaseAuth` + role check; chip renders client-only after hydration.
- **Risk**: voiding a match must reverse `flex_rating_history` and `flex_standings`. Wrap in a single SECURITY DEFINER RPC `void_flex_match(match_id, reason)` so partial failures roll back.
- **Rollback**: lens is additive — remove `<StaffLensToggle/>` from nav + `<StaffLensBanner/>` from root; new server fns are admin-gated and safe to leave dormant.

## Execution order
1. Foundation (hook + 4 components + banner in `__root.tsx`).
2. Surface A (`/u/$handle`).
3. Surface B (`/leagues/$slug`).
4. Surface C (`/flexmatch/...`) + `voidFlexMatch` migration RPC + server fns.
5. Surface D (order page) + refund/replay server fns.
6. Permission gating + tooltips.
7. Gatekeeper verification screenshots.
