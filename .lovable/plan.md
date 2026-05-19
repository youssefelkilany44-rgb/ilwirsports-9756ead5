
## Goal

The "Edit profile" row on `/settings/account` currently links to `/profile` (the public profile tab), which is wrong. Replace it with a dedicated Edit Profile screen that lets the user update avatar, username, display name and bio, saves to the backend, and refreshes the avatar/name everywhere in the app.

## Scope (what changes)

1. **Route fix** — `src/routes/settings.account.tsx`
   - Change the first row `to: "/profile"` → `to: "/settings/account/edit"`.

2. **New route** — `src/routes/settings.account.edit.tsx`
   - Auth-gated (same `beforeLoad` pattern as siblings).
   - Loads current profile (`profiles`: `display_name`, `username`, `avatar_url`, `bio`) via the existing browser supabase client.
   - Form fields:
     - **Avatar** — tap to choose camera or gallery, reuse `src/components/onboarding/AvatarCropModal.tsx` for square 512×512 crop (already handles centering, zoom, compression, JPEG @0.9). Shows live preview inside a circular `Avatar` with loading overlay during upload.
     - **Username** — lowercase, 3–20 chars, `[a-z0-9_]`. Live validation. On save, check uniqueness via `select id from profiles where username = ? and id <> me` and surface "Username already taken".
     - **Display name** — 1–60 chars, required.
     - **Bio** — optional, 0–160 chars, counter.
   - **Save** button: disabled until dirty + valid; shows loading / success / error states with `sonner` toasts and inline field errors. Autosaves the avatar immediately on crop confirm; text fields save on explicit Save tap (prevents accidental username churn).
   - Matches existing premium dark / glassmorphism / emerald styling used in `settings.account.tsx` (same header, gradient glow, card with `bg-card/50 backdrop-blur-2xl`, framer-motion entry).

3. **Avatar upload pipeline** (inside the new route, all client-side via `@/integrations/supabase/client`)
   - Bucket `avatars` already exists and is public (confirmed).
   - Path: `${user.id}/avatar-${Date.now()}.jpg` (timestamp prevents CDN cache staleness).
   - `supabase.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: false })`.
   - Get public URL, write to `profiles.avatar_url` and `auth.updateUser({ data: { avatar_url } })` so Supabase user metadata is in sync.
   - Best-effort delete the previous avatar object for the same user (parse path from old URL); failures are swallowed (don't block save).
   - Errors: invalid type / >5 MB / network / storage permission → user-facing toast + inline state, no partial DB write.

4. **App-wide refresh**
   - After any successful save, invalidate the React Query keys already used elsewhere so the avatar/name re-fetch everywhere (Profile tab, chats, clubs, sessions, comments):
     - `queryClient.invalidateQueries({ queryKey: ["settings", "account", "profile-header"] })`
     - `queryClient.invalidateQueries({ queryKey: ["identity"] })` (used by `/profile`)
     - `queryClient.invalidateQueries({ predicate: (q) => Array.isArray(q.queryKey) && q.queryKey.some((k) => typeof k === "string" && /profile|identity|me|chat|club|session/i.test(k)) })` as a belt-and-braces sweep.
   - Call existing `notifyProfileUpdated` server fn (`src/lib/profile-cache.functions.ts`) to drop the server-side profile cache used by payments/participant lists.
   - Auth state already broadcasts via `onAuthStateChange` from `auth.tsx`; `updateUser` metadata change triggers it for live header refresh.

5. **Error / edge handling**
   - Empty username → inline error, save disabled.
   - Duplicate username → toast + inline error after the uniqueness check; no DB write.
   - Image > 5 MB or non-image MIME → toast, modal stays closed.
   - Upload failure → toast, avatar reverts to previous URL, no DB update.
   - 401 / session expired → redirect to `/login` via the same pattern as siblings.
   - All updates are transactional from the user's POV: avatar saved separately, text saved together; partial failures roll the UI back.

## Out of scope

- No changes to the public `/profile` tab UI.
- No schema migrations (the `profiles` table already has `display_name`, `username`, `avatar_url`, `bio`; the `avatars` storage bucket already exists and is public).
- No new server functions beyond the existing `notifyProfileUpdated`.
- No changes to onboarding, chat, clubs, sessions code — they already read `profiles.avatar_url` / `display_name` and will pick up the new values via their existing queries once invalidated.

## Files touched

- `src/routes/settings.account.tsx` — single-line change to the "Edit profile" `to` target.
- `src/routes/settings.account.edit.tsx` — **new** file containing the edit form, avatar pipeline, save logic, validation, and toasts. Reuses `AvatarCropModal`, `Avatar`, `Textarea`, `requestCameraAccess`, `notifyProfileUpdated`.

## Verification

- Tap **Edit profile** from `/settings/account` → lands on `/settings/account/edit` (not `/profile`).
- Change avatar → cropper opens → confirm → spinner → new avatar shows immediately on the edit screen AND on `/settings/account` header AND on `/profile` tab.
- Change username to one already taken → inline error, no write.
- Change display name + bio → Save → success toast → values persist after refresh.
- Hard refresh `/settings/account/edit` → all fields rehydrate from DB.
