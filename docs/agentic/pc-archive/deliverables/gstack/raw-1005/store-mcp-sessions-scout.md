# Store save/preview, MCP coverage, session share links: scout report (store-mcp-scout, 2026-10-06)
Repo: D:/app/ilwirsports2/_codex_work/phase-c-0929 @ a4888e3c2. Research only; no repo files modified. All paths are relative to the repo root.

---------------------------------------------------------------------------------------------------
## 1. "Save in admin should be live fast like Shopify; preview is confusing"

### 1.1 What the admin editor actually does
Editor: src/routes/admin.store.products/-product-dialog.tsx. Parent: src/routes/admin.store.products.tsx.
The editor has two buttons, rendered by a loop at -product-dialog.tsx:1407-1782:
- "Save draft" (mode="draft", label at :1781; tooltip at :1779: "Save FAQ + pillars as draft ... invisible to shoppers")
- "Save & publish content" (mode="publish", label at :1780)

Data flow:
1. The form builds `payload` at :1513-1525 with `validation_intent: mode==="publish" ? "publish" : "edit"` (:1524). Only publish mode puts faq/pillars into the payload (:1526-1529).
2. In publish mode the client runs gates before saving: client JSON-LD/feed rules (:1530-1625), then a feed-diff server call (:1627-1644).
3. `saveProductWithContent` (src/lib/store-product-save.ts:13-41) calls:
   a) `onSave` = `handleSave` -> `save.mutateAsync` -> server fn `upsertProduct` (admin.store.products.tsx:130-153, 587)
   b) `upsertProductDraftContent` (admin.functions.ts:1540). Draft mode writes FAQ/pillars into `product_seo_drafts`. Publish mode clears that row.
4. Server `upsertProduct` (src/lib/admin.functions.ts:1309-1457) works like this:
   - `isPublishing = shouldValidateProductCatalogTruth(...)` (:1349; definition at src/lib/store-product-truth.ts:71-82). It is true when intent is "publish", or when the row goes inactive -> active.
   - **Already-published product + "Save draft":** `isPublishing` is false, so the payload goes straight to `products.upsert` (:1402-1407). title/price/description/metadata/images-meta are written to the LIVE row. Only FAQ/pillars are held back.
     - The success toast still says "Draft saved (invisible to shoppers)" (-product-dialog.tsx:1736). That message is FALSE for every base field.
   - **Already-published product + "Save & publish content":** this is a non-atomic hide-then-republish.
     - :1390-1394 forces `is_active=false, status='draft', catalog_visible=false`, then upserts (product is now OFF the store).
     - Then `publishProduct` (src/lib/store/product-authority.server.ts:328-355) runs readiness and RPC `publish_product_atomic` (supabase/migrations/20261003103000_publish_visibility.sql:48-72).
     - If server readiness throws `PublishNotReadyError` (:335/:344), the upsert is already committed. **The live product is left unpublished/hidden.**
   - "Active" checkbox: -product-dialog.tsx:1033. Unticking it on a live product calls `unpublishProduct` (:1415-1416).
5. After success, the dialog invalidates only `["admin-product-draft-ids"]` and `["product-draft",id]` (:1673-1678). The parent invalidates `["admin-products"]`, `["admin-product-draft-ids"]` and `["staging-state"]` (admin.store.products.tsx:133-137).
   **No `["storefront", ...]` key is ever invalidated.**

### 1.2 The separate "staging / Deploy live / Preview" layer (the source of confusion)
- StagingBar (src/routes/admin.store.tsx:238-) shows "Staging · changes ready" plus "N draft product(s)". It also renders the Preview button (:392-397) and the Deploy live button.
  - N comes from `getStagingState` (src/lib/store-admin.functions.ts:316-366), which counts `products.status='draft'`.
- `deployStoreLive` (store-admin.functions.ts:368) calls RPC `deploy_store_live`. Its only body is in supabase/migrations/20260514063403_*.sql (later migrations only re-grant or harden it). It does two things:
  - flips EVERY product/collection/homepage-section with `status='draft'` to `'published'`
  - snapshots the result to `store_versions`
  - It does NOT set `is_active` or `catalog_visible`.
- The public catalogue view requires `is_active AND status='published' AND archived_at IS NULL AND draft_of IS NULL AND publish_at<=now AND (catalog_visible OR power_up)` (supabase/migrations/20261003108000_public_view_capabilities.sql:74).
  - So for PRODUCTS, Deploy live neither causes nor is needed for visibility. Product visibility is owned by `publish_product_atomic`.
  - Deploy is still meaningful for collections and homepage sections.
- Sub-tab copy is wrong for products:
  - admin.store.tsx:183: "Edits stay in DRAFT until you Deploy live — customers keep seeing the current version meanwhile." Untrue: base-field edits on a live product hit the live row immediately.
  - admin.store.tsx:189 (Preview): "staged DRAFT — what customers WILL see after the next Deploy live".
- Preview = `/admin/store/preview/*` (admin.store.preview.tsx plus index/product/cart/checkout/order children). It is a sandbox storefront.
  - Data comes from src/lib/store-preview.functions.ts: `getPreviewStorefront` :92 / `getPreviewProduct` :187.
  - These read ALL non-archived products incl. drafts (:157-161), OR a pinned `store_versions` snapshot (`admin_preview_prefs`, :49-60, version picker in admin.store.preview.tsx:75-104).
  - Carts/orders go to `preview_cart_items` / `preview_orders` (fake checkout).
  - It shows drafts mixed with live rows. The FAQ/pillar drafts are in `product_seo_drafts` and are NOT shown. So it is not "what customers will see".
- `/admin/store/pdp-check` (admin.store.pdp-check.tsx) is a different tool. It iframes the LIVE public PDP at 4 phone widths. It is harmless and useful; rename it to "Mobile PDP check".

### 1.3 Why the storefront looks stale after a save (exact staleness)
**Server/edge side: no caching found.**
- Store server fns `listProducts` / `getProduct` (src/lib/store.functions.ts:9, :56) read the `store_public_products` view live, with no cache.
- No Cache-Control/s-maxage is set on /store or /product/$slug HTML or on server-fn responses. The only Cache-Control hits are OG/seo/signed-action endpoints (src/server.ts sets no-store only on error JSON).
- wrangler.jsonc has no cache config.
- public/firebase-messaging-sw.js:95-114 only adds an offline fallback for navigations (network-first) and monitors push assets. It does not cache /store JSON. The VitePWA/workbox SW was removed (vite.config.ts:76-87).
- No materialized view and no cron feed sit between `products` and the storefront.
- The only server cache is best-seller badge IDs: 5 min per isolate (src/lib/store-badges.server.ts:23-24). This affects badges only.
- Unverifiable from the repo: Cloudflare dashboard cache rules. Confirm none cache `/_serverFn/*` or HTML.

**Client side: this is the cause.**
- Global defaults (src/lib/query-client.ts:312-316):
  - staleTime 2 min, gcTime 30 min
  - **refetchOnMount: false**
  - refetchOnWindowFocus: false
- Storefront hooks (src/components/store/useStorefrontData.ts):
  - `useStorefrontProducts` ["storefront",src,"products"]: staleTime 60s, gcTime 5 min (:99-112)
  - `useStorefrontHome` ["storefront",src,"home"]: staleTime 60s, gcTime 5 min (:168-196)
  - `useStorefrontProduct` ["storefront",src,"product",slug]: staleTime 30s, gcTime inherited = 30 min (:202-232)
  - None of them overrides `refetchOnMount`. So once cached, remounting /store or a PDP does NOT refetch even when stale. With focus refetch off and no interval, a mounted tab never refreshes.
- Max staleness a shopper sees after a save:
  - First visit or hard reload: fresh (0s, modulo DB).
  - Same-tab shopper who already opened /store: stale until the query is garbage-collected (5 min after leaving /store) or a reload. If they keep returning within 5 min, or the tab stays mounted, staleness is unbounded.
  - Same-tab PDP: up to 30 min after the last PDP view. Note that the PDP `<head>` loader (`getProductSeo`, _tabs.product.$slug.tsx:119-137) DOES refetch per navigation, so the title/meta can be new while the body is old.
  - Badges: up to 5 min.
- **Admin's own tab:** the admin save never invalidates ["storefront"]. An admin who browsed /store earlier, saves, then opens /store sees the OLD data. This is the most likely cause of the "doesn't reflect" complaint.

### 1.4 Minimal changes for "Save = live within seconds" (published products)
1. Invalidate the storefront cache on every product mutation.
   - Add `qc.invalidateQueries({queryKey:["storefront"]})` (plus `["product-extras"]`) in `save.onSuccess` (admin.store.products.tsx:133-137) and in the archive/restore/duplicate/remove mutations (:154-192).
   - The dialog success block (-product-dialog.tsx:1673-1678) should do the same.
2. Make shopper queries refresh.
   - In useStorefrontData.ts, set `refetchOnMount: true` (or "always" for the PDP) and `refetchOnWindowFocus: true` on the 3 storefront queries.
   - Optionally lower staleTime to 15s. Result: other shoppers see edits on their next navigation or tab focus (seconds).
   - Optional: Supabase realtime on `products` UPDATE -> invalidate ["storefront"].
3. Fix the editor semantics for already-live products.
   - Rename "Save draft" to "Save" when `editing.is_active`, and change the toast at :1736 to "Saved — live on storefront".
   - In `upsertProduct` (admin.functions.ts:1390-1394), do NOT force-hide a row that is already active. When `before.is_active===true`, validate catalog truth first, then update in place (like `updateProductDraft`, product-authority.server.ts:160-193) without the hide/re-publish round-trip. This removes the "failed publish hides the live product" bug.
4. Fix copy: admin.store.tsx:183 and :189. Products go live on Save; Deploy live is for homepage/collections only.
   - Consider excluding products from the StagingBar "N draft product(s)" count, or relabelling it "N unpublished products".

### 1.5 Preview: where it is referenced and whether it can be hidden
Nav references:
- admin.store.tsx:97 (Automate group tab "Preview")
- admin.store.tsx:392-397 (StagingBar button)
- src/routes/admin.tsx:177 (admin sidebar "Store Preview")
- admin.store.tsx:188-189 (guidance copy)
- src/lib/admin-operations-registry.ts:238, :1828-1880 (route inventory; covered by src/test/admin-registry-inventory.test.ts)

Code coupling:
- Shared store components branch on `source==="preview"` and link to preview routes: Cart.tsx:207-208,267,413; Checkout.tsx:477,492,712,773; ProductDetail.tsx:763,869,1222; Storefront.tsx:226,822,914,990; useAddToCartFlow.ts:182.
- Storefront.tsx:914 uses a typed literal `to="/admin/store/preview/product/$slug"`, so deleting the route files breaks the TS build.

Recommendation: HIDE, don't delete.
- Remove the 3 nav entries (admin.store.tsx:97, :392-397; admin.tsx:177) and the :188-189 copy.
- Keep the route files and registry entries (mark them hidden/internal) so tests and typed links keep compiling.
- Hiding is safe: nothing in the save/publish path depends on preview. The only side effect is `staging-state` invalidation, which is shared with StagingBar.
- If removing later, first strip the `source:"preview"` branches from the 5 store components and the registry entries.

---------------------------------------------------------------------------------------------------
## 2. MCP inventory and gaps

### 2.1 Auth model
- src/lib/mcp/index.ts:89-92: `auth.oauth.issuer({ issuer: https://<ref>.supabase.co/auth/v1, acceptedAudiences:"authenticated" })`. Every caller is a signed-in Supabase user.
- Handler: src/routes/mcp.ts:15 (`/mcp`, with protected-resource metadata).
- Role guards:
  - `requireAdmin`: src/lib/mcp/tools/_admin.ts:34. Checks `has_role` for admin (:44), then super_admin (:53).
  - `requireStaff(ctx, roles)`: _staff.ts:36. Loops `has_role` per role (:52).
  - `STORE_ROLES = admin, super_admin, store_manager` (_staff.ts:34).
- Write tools use the service-role client (`supabaseServiceRole`, _admin.ts:15), so RLS is bypassed and ownership checks must be explicit.
- There is NO host-scoped guard (nothing like `assertHost`) in MCP. User tools use `ctx.getUserId()`.
- Generic `admin_insert/update/delete` are blocked on catalog tables by _store-catalog-guard.ts (products, product_images, product_variants, product_packages, product_ai_drafts, store_* ...). **`sessions` is NOT protected**: an admin can raw-update sessions, bypassing change log and notifications.

### 2.2 Product tools (registered in index.ts)
RO = read-only, W = writes.

| tool | RO/W | guard | purpose |
|---|---|---|---|
| admin_list_products / admin_get_product_detail / admin_diagnose_product / admin_store_overview | RO | STORE_ROLES | catalog reads/diagnosis |
| admin_get_channel_feed_status / admin_get_recent_store_errors | RO | admin | feed/errors |
| store_create_product_draft | W | STORE_ROLES | insert inactive draft. Only fields: title, slug, description, price_cents, currency, product_kind, billing_model |
| store_update_product_draft | W | STORE_ROLES | `patch: record<string,any>` -> `updateProductDraft` (strips is_active/status/catalog_visible + id/draft_of/archived_at). **On a published product this is a LIVE edit of any column.** No zod/productSchema validation and no catalog-truth recheck. |
| store_set_variants | W | STORE_ROLES | replace variant set |
| store_attach_digital_asset | W | STORE_ROLES | digital file by URL |
| attach_product_media_with_confirmation | W | admin | rehost image onto a draft. **Refuses active products** (attach-product-media-with-confirmation.ts:39-40) |
| store_publish_product_with_confirmation | W | STORE_ROLES | two-step: preview + 15-min token -> `publishProduct`. Optional `apply_draft_id` applies one field_patch (store-publish-product-with-confirmation.ts:116-146) |
| publish_product_with_confirmation | W | STORE_ROLES | older duplicate publish tool |
| draft_edit_product_fields | W (product_ai_drafts only) | STORE_ROLES | proposes a patch (title, subtitle, description, price_cents, currency, status, is_active, slug, metadata, faq). Applied only via apply_draft_id above. status/is_active are then stripped. |
| list_product_drafts / get_product_draft / save_product_draft / restore_product_draft | RO/W | admin/staff | product_ai_drafts history |
| publish_product_page | W | admin | copy FAQ/pillar draft into live columns (two-step) |
| import_product_url_as_draft / store_import_marketplace_product / store_get_import_status / store_retry_import | W/RO | admin | URL -> inactive draft |
| ilwir_generate_product_page_draft / _video_prompt / _canva_brief / _product_media_plan | RO | admin | content generation |
| feed_preview_diff / validate_product_jsonld / list_product_audit_events / export_product_audit_csv | RO | admin | QA/audit |
| draft_edit_store_section | W (draft) | admin | homepage section draft |
| run_ask_action | W | per action | includes store_draft_product, store_update_price_stock, store_publish_product (src/lib/ask-ilwir/registry.ts:368, 406, 482) |

Marketplace support (store_import_marketplace_product -> src/lib/product-import.functions.ts:75-82 `marketplaceProvider`):
- providers: aliexpress (any aliexpress.*), **shopee: only shopee.com.my and *.shopee.com.my**, amazon.*, tiktok.*, everything else "generic"
- extractors: direct_html | public_reader | apify_actor
- generic HTML parses JSON-LD Product (product-import-html.ts:80)
- Lazada only via the Apify dataset import (`importProductsFromApify`, :610)
- **No Shopify adapter.** Shopify URLs fall to "generic" (JSON-LD/OG); the Shopify `/products/<handle>.json` endpoint is not used.
- **No "create from JSON payload" tool** that takes title, description, images, variants, price in one call.

Gaps:
- (a) ChatGPT edit-any-field + publish:
  - Text/price/metadata fields: possible via `store_update_product_draft` (live, unvalidated) or `draft_edit_product_fields` + `store_publish_product_with_confirmation(apply_draft_id)`. Two overlapping paths.
  - Missing: edit images on a live product (attach refuses active; product_images is blocked in admin_update); reorder/alt-text images; unpublish/archive tool; schema validation + catalog-truth check on live updates; collection assignment.
- (b) JSON/URL add:
  - JSON: only the 7-field create, then set_variants, then attach_media (draft only).
  - Shopify: no adapter.
  - Shopee: MY host only; JS-rendered pages realistically need apify_actor.
  - Recommend `store_create_product_from_json` (full productSchema + variants + image URLs -> draft) and a Shopify `.json` adapter in `marketplaceProvider` / `importCandidates`.

### 2.3 Session tools

| tool | RO/W | guard | purpose |
|---|---|---|---|
| find_sessions | RO | any | discovery |
| get_session_brief | RO | any | session summary |
| list_my_sessions / list_my_upcoming_sessions / get_my_session_detail / get_match_day_checklist / get_my_qr_check_in_status | RO | self | player views |
| join_session_with_confirmation / leave_session_with_confirmation | W | self | player join/leave |
| draft_edit_session | "W" | **admin only** | writes ONLY a store_audit_log row "draft.session_edit" (draft-edit-session.ts:61-77). **Nothing ever applies it**: no consumer of "draft.session_edit" exists in src. Dead end. |
| competition_staff_action, admin_close_season, admin_staff_recovery, admin_standings_review, admin_season_close_readiness | mixed | COMPETITION_ROLES | leagues, not sessions |

Host operations: every one of these is MISSING from MCP. The app server fn exists in each case.

| operation | existing server fn |
|---|---|
| create session | `createSession` src/lib/sessions.functions.ts:117 |
| edit time/venue/capacity/price/description | `updateSessionFields` src/lib/session-manage.functions.ts:196. EditInput: title, description, start_at, end_at, venue_*, lat/lng, capacity, fee_cents, min_skill, game_template, play_format ... Host check `assertHost` :39. Writes session_change_log + notifies. |
| cancel | `cancelSessionWithBroadcast` session-manage.functions.ts:653 (also `cancelSession` sessions.functions.ts:436) |
| lock joins | `toggleSessionJoinLock` :779 |
| message attendees | `sendSessionPlayerUpdate` :931 |
| roster | `listAttendance` attendance.functions.ts:884; `getRosterReliability` session-attendance.functions.ts:182 |
| check-in QR | `getSessionCheckinCode` attendance.functions.ts:1103 |
| attendance review | `listAttendanceReviews` :1150, `resolveAttendanceReview` :1132, `reconcileAttendance` host-ops.functions.ts:489 |
| close/recap | `openSessionWrapup` session-wrapup.functions.ts:83, `finalizeSessionArena` session-arena.functions.ts:910, `resolveSessionMvp` :330 |
| share link | `ensureSessionShareInvite` sessions.functions.ts:2047 / `getSessionShareInvite` :2134 |

Recommendation:
- Add a host guard `requireSessionHost(ctx, session_id)`: host_id == userId, or co-host/club admin, mirroring assertHost.
- Wrap the existing server-side logic, not raw table writes, so change log and notifications fire.
- Use a two-step confirm for cancel/message/edit.
- Replace or remove `draft_edit_session`.
- Add `sessions` to the admin_update protected list.

---------------------------------------------------------------------------------------------------
## 3. Session share links and OG after a host edit

**Share URL builder:** `buildSessionShareUrl` (src/lib/routes.ts:245-265).
- Public sessions: `/join/<slug>`; if there is no slug, fall back to session-by-id.
- Private/club/unlisted: `/invite/<code>`.
- Callers: ShareSheet.tsx:146-155 and PlayerShareSheet.

**Slug lifecycle:**
- Assigned once at insert by trigger `ensure_session_slug_on_insert` (supabase/migrations/20260810153000_live_join_and_session_slug.sql:112-153, `WHEN NEW.slug IS NULL`). The comment says "edits never need to regenerate it".
- `updateSessionFields` never touches slug. **Host edits do NOT change the slug, so old links keep working.**
- `claimSessionSlug` (src/lib/slug.functions.ts:124-170) can rename a slug, but it has no UI caller (only a test). No slug-history/redirect table exists. If it is ever wired, old links would show "not found"; add an alias table first.
- Cosmetic: the slug keeps the ORIGINAL title (e.g. renamed "Tuesday futsal" keeps `/join/tuesday-futsal`).

**OG/preview content:**
- All three share pages use a STATIC image: `${APP_ORIGIN}/og-default.jpg?v=3`.
  - session.$slug.tsx:50, $locale.session.$slug.tsx:69, join.$slug.tsx:27
  - Reason given in comments: WhatsApp/FB drop SVG.
  - So the image never reflects edits, and is never stale either.
- `/session/<slug>` head:
  - Built from the SSR loader `previewSessionBySlug` (slug.functions.ts:51-61; uncached, public-only). Text is therefore fresh on every crawl.
  - og:title is "sport · venue · date" (session.$slug.tsx:65-67), not the session title.
  - The date is formatted in the Worker's timezone (UTC). Late-evening MYT sessions can show the previous day.
- `/join/<slug>` (the URL hosts actually share for public sessions): the head is fully GENERIC ("You're invited — ILWIR", join.$slug.tsx:22-40), with no loader data. Edits to title/time/venue never appear in WhatsApp previews of the primary share link.
- Dynamic SVG OG endpoints are orphans: no page `head()` references them (grep).
  - api.public.og.session-slug.$slug.ts, api.public.og.session.$sessionId.ts, api.public.og.join.$slug.ts
  - They are cached `public, max-age=300, s-maxage=900` (og-fallback.server.ts:76); og.session.$sessionId uses max-age=300, s-maxage=600 (:117).
  - They render time in UTC ("... UTC").
- External staleness:
  - WhatsApp/Facebook cache link previews on their side, often for days.
  - `pingSocialScrapers` (admin.functions.ts:1497) exists for products only. It is not called on session edit.

Recommended minimal changes:
- Give `/join/$slug` the same loader + content head as `/session/$slug` (title, date in Asia/Kuala_Lumpur, venue).
- Format dates with an explicit `timeZone` (session tz or Asia/Kuala_Lumpur).
- Optionally render a PNG/JPEG dynamic OG (not SVG) keyed `?v=<updated_at>`.
- On `updateSessionFields`, best-effort call the FB re-scrape for `/join/<slug>`.
- Delete or keep the orphan SVG OG routes deliberately.
