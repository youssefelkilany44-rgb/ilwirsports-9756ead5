# ILWIR SPORTS — DESIGN.md

## Single Source of Truth: COPY THE EXISTING APP

This document is a **copy-cat directive**. Rebuild ILWIR SPORTS to be visually,
structurally, and behaviorally **indistinguishable** from the current uploaded
project. This is NOT a redesign. NOT a refresh. NOT a reinterpretation.

The current codebase in `src/` is the canonical source of truth. When in
doubt, open the existing component and replicate it exactly.

---

## 1. Absolute Rules

- DO NOT redesign any screen, card, chip, badge, sheet, modal, or layout.
- DO NOT modernize typography, spacing, color, or motion.
- DO NOT replace shadcn/ui components with alternatives.
- DO NOT introduce new navigation patterns or route structures.
- DO NOT simplify the schema, RLS, triggers, or notification pipelines.
- DO NOT change URL shapes (`/u/`, `/session/`, `/club/`, `/join/`, `/invite/`, `/ref/`, `/deen/`, `/store/`, `/host`, `/verify/`, `/elite`, `/discover`, `/saved`).
- DO NOT add ambient animation (no infinite glows, drifts, pulses, animated
  backgrounds). See `mem://design/motion-policy.md`.
- DO NOT introduce dead UI, mock buttons, or placeholder click paths.

---

## 2. Visual System (Copy Exactly)

### Tokens
Pull every color, gradient, shadow, radius, and font from `src/styles.css`.
Never write raw Tailwind color classes (`text-white`, `bg-black`) — always use
semantic tokens (`text-pearl`, `bg-emerald-core`, `bg-card`, `text-mist`,
`text-emerald-glow`, `bg-gradient-emerald`, `shadow-elegant`, `text-gold`).

### Typography
- Display: `font-display` (as defined in `styles.css`)
- Body: default sans
- Uppercase chip/eyebrow text: `text-[10px] uppercase tracking-[0.2em]`
- Card titles: `font-display text-[15px] font-bold leading-tight text-pearl`

### Surfaces
- Cards: `rounded-3xl border border-border bg-card shadow-elegant`
- Hover state: `hover:border-emerald-core/40`
- Image overlays: `bg-gradient-to-t from-card via-card/40 to-transparent`
- Backdrop blur: `backdrop-blur-md` only (never `backdrop-blur-2xl/3xl`)

### Motion (static-premium)
Allowed: tap feedback, sheet/modal transitions, skeleton→content swap,
reduced-motion-gated one-shot celebrations. Loading uses the static
`<Shimmer/>` component — never per-row Framer animations.

---

## 3. Session Card — Reference Implementation

The canonical session card is `src/components/cards/SessionCard.tsx`. Every
session surface (home rails, discover grid, club detail, profile timeline,
search results) MUST use this component or match it pixel-for-pixel:

- 36-unit cover image with sport chip (top-left), live chip when applicable,
  price chip (top-right).
- Title block with 2×2 metadata grid: venue, time, joined ratio, skill.
- Capacity bar (`bg-gradient-emerald`) with `{distance} km away` link to
  `/sessions/map` and `Quick join →` CTA.
- Link target: `/sessions` with `search.highlight = session.id`.

Do not invent variants. Use the `compact` prop for horizontal rails.

---

## 4. Chip & Badge System

Copy the existing chip treatments from `SessionCard.tsx`,
`src/components/sessions/`, `src/components/cards/ClubCard.tsx`,
`src/components/tournaments/*`. Preserve:

- Shape: `rounded-full`
- Padding: `px-2.5 py-1`
- Type: `text-[10px] font-semibold uppercase tracking-[0.2em]` or
  `text-[11px] font-medium`
- Live chip: `bg-emerald-core/15 text-emerald-glow` with double-dot pulse
- Status chips: backgrounds derived from semantic tokens only
- Backdrop chips on imagery: `bg-background/70 ... backdrop-blur`

No new chip styles. No emoji. No gradients on text.

---

## 5. Routes & Click Paths

Preserve the full route tree under `src/routes/`. Premium URL shapes live in
`src/lib/routes.ts` — use the helpers (`shareUrl.*`, `path.*`,
`buildSessionShareUrl`, `buildSessionInviteShareUrl`) for every share, OG,
deep link, and QR surface. Never hand-build URLs and never leak preview
hostnames.

Core route families to preserve:

- Onboarding: `/onboarding/*`
- Auth: `/login`, `/signup`, `/forgot-password`, `/reset-password`
- Profile: `/u/$handle`, `/profile`, `/settings/*`
- Sessions: `/sessions`, `/sessions/$id`, `/sessions/map`, `/session/$slug`, `/join/$slug`, `/invite/$code`
- Clubs: `/club/$slug`, `/clubs/$id`
- Tournaments: `/tournaments/*`
- Store: `/store/*`
- Host hub: `/host`
- Discover / Saved: `/discover`, `/saved`
- Admin: `/admin/*` (dashboard, analytics, reports, moderation, users, sponsors, diagnostics, roles)
- Legal: `/privacy`, `/terms`, `/guidelines`
- Public APIs / webhooks: `src/routes/api/public/*`

Every clickable element must navigate or mutate against the real backend.
No dead UI. No `console.log`-only handlers.

---

## 6. Frontend Behavior

Replicate exactly:

- Loading: `<Shimmer/>` skeletons that match final layout
- Empty states: existing illustrations/copy under `src/components/*`
- Sheets/modals: shadcn sheet/dialog with existing transitions
- Search/filter/sort/pagination: existing debounce hooks
  (`use-debounce`, `use-horizontal-drag-scroll`, etc.)
- Realtime: existing Supabase channels (notifications, presence, sessions)
- Hydration: gate SSR-sensitive classes (e.g. `animate-spin`) on a
  `mounted` flag

---

## 7. Backend Connectivity

All frontend surfaces must be backend-connected via:

- Browser client: `@/integrations/supabase/client` (RLS as user)
- Auth-protected server fns: `requireSupabaseAuth` middleware +
  `createServerFn` in `src/lib/*.functions.ts`
- Admin operations: `@/integrations/supabase/client.server` (server-only)
- Webhooks/public APIs: `src/routes/api/public/*` with signature verification

Bearer attacher (`attachSupabaseAuth`) must remain registered in
`src/start.ts` `functionMiddleware`.

---

## 8. Authentication

Replicate the existing flow:

- Email/password signup + login
- Google OAuth via the Lovable broker (`lovable.auth.signInWithOAuth("google", ...)`)
- Forgot password → `/reset-password` page with `supabase.auth.updateUser({ password })`
- Onboarding redirect for new accounts
- Role-based redirects (admin → `/admin`)
- Session persistence + `onAuthStateChange` at root
- Prevent duplicate emails and duplicate usernames
- Protected routes under `_authenticated` layout

---

## 9. Admin System

Preserve admin dashboard, feature flags, analytics, reports, moderation,
announcements, sponsor management, user management, diagnostics, and role
management. Match existing layout, table styling, action menus, and
activity timelines (`src/components/admin/ActivityTimeline.tsx`).

Roles use the `has_role(user_id, app_role)` SECURITY DEFINER pattern — never
store roles on profiles.

---

## 10. Database & Storage

Preserve the schema in `docs/db-dump/supabase/migrations/`:

- Tables, relationships, triggers, RLS policies, GRANTs
- Notification pipelines (`create_notification`, `admin_broadcast_notification`)
- Session lifecycle (`join_session`, `promote_waitlist`)
- Tournament lifecycle (`tournament_match_advance_winner`, `tournament_match_settle`, `tournament_mvp_resolve`)
- Order totals (`orders_recompute_totals`)
- `touch_updated_at`, `handle_new_user`, `club_members_count_sync`

Storage buckets to preserve: avatars, gallery media, chat media, payment
uploads, sponsor assets, store assets, branding assets.

---

## 11. Reconstruction Priority

1. Visual fidelity
2. Route fidelity
3. Interaction fidelity
4. Backend connectivity
5. Optimization

If optimization conflicts with fidelity, **preserve fidelity**.

---

## 12. Inference Rule

If a screen or asset is missing, infer it from **adjacent existing screens**
and the established ILWIR design language. Never invent new visual systems.
Never generate replacements when evidence already exists in the codebase.

---

## Final Directive

Treat ILWIR SPORTS as an existing production platform being restored after
infrastructure loss. The final application should look, navigate, and behave
like the original ecosystem — not a redesigned interpretation.
