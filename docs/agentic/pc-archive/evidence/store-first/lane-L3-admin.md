# Lane L3 — Admin Store + MCP Edit-to-Live — Evidence Report

**Lane:** L3 (Admin store + MCP edit-to-live) · **Target:** https://ilwirsports.app (live, SHA `57b536b9c…`, Spec 016 tip)
**Account used:** `qa-admin@ilwirsports.app` (ADMIN, Elite) — QA accounts only, no passwords recorded
**Date:** 2026-10-06 · **Workspace:** `D:/app/ilwirsports2/_codex_work/workspace-move-recovery`
**Artifacts:** `evidence/store-first/lane-L3/` (screenshots + JSON logs), scripts `evidence/store-first/lane-L3/*.mjs`

---

## DID

- Loaded/attempted the three required skills (see SKILLS TABLE).
- Read the deployed admin-store surface + MCP tool contracts; reconciled them against the live app and the DB (`project_id 30f83fcd-…`, SELECT-only).
- Built a Playwright harness (chromium-1243 via explicit `executablePath`) with a resilient login helper, and exercised A1–A8 against **live**.
- Created 4 `[QA]` products, exercised create → variants → media → publish → edit-to-live → unpublish/archive, then **archived all 4**.
- Queried SQL to verify every claimed DB state and to run negative controls for each reported absence.

---

## EVIDENCE

### A1 — Create `[QA]` physical product (MYR 59, S/M stock, 3 photos w/ alt) → Publish · **PASS**
- Created `qa-training-tee-a1` (id `335d98df-336f-4951-a934-8c6945053a6d`) via `store_create_product_from_json`: physical, MYR 5900, variants S(stock 4)/M(stock 6), **3 images with distinct alt text and positions 0/1/2**.
- **Blank SKU did not crash:** variant `sku:""` accepted → persisted as `sku=null` (verified in `product_variants`).
- Publish readiness returned `publishable:true, reasons:[]` → published with confirm token → `is_active=true, status=published, catalog_visible=true`.
- Evidence: publish responses; SQL join on `products/product_images/product_variants`; `a7-products.png` (list shows all `[QA]` rows).
- Admin **UI dialog also reachable** and fully mapped (`a1-dialog.log`, `a1-dialog-open.png`): kind buttons *Physical — ships / Digital download / External link / XP Power-Up*, `Save draft`, `Save & publish content`.

### A2 — Edit-to-live timing (SC-4 ≤ 60 s) · **PASS — 15.7 s**
- Live edit: `store_update_live_product` → `{is_live:true, changed_fields:["title"]}` returned synchronously (editor reflects the new value **immediately**).
- Fresh incognito context, single page load, polled `/product/qa-training-tee-a1`:
  **`found:true`, `elapsed_ms_from_t0 = 15710` (≈15.7 s)** — within the ≤60 s target.
- PDP body confirmed: `"[QA] Training Tee A1 v3" … MYR 59.00 … S M … ONLY 4 LEFT IN S … 1 / 3`.
- Evidence: `a2-v3.log`, `a2-qa-training-tee-a1-hit.png`.
- ⚠️ Method note: an earlier **reload-loop** poll produced a false negative (reloads abort hydration). A single-load poll is required; a 45 s single-load control on the real product `ilwir-obsidian-energy` rendered fine (all `_serverFn` = 200, no console errors).

### A3 — Digital PDF: `is_current=true`; storage URL not public · **PASS**
- `product_digital_assets.is_current=true` for both `[QA]` digital products (`qa-free-dua-card`, `qa-ramadan-training-plan`), bucket `store-digital`.
- `GET …/object/public/store-digital/digital/<pid>/<uuid>.pdf` → **HTTP 400** (not public).
- Negative control: `GET …/object/public/store-assets/products/<img>.webp` → **HTTP 200** (proves the 400 is meaningful, not a generic failure).
- Authenticated `GET …/object/store-digital/…` without token → **HTTP 400**.
- Evidence: `lane-L3` shell output; `storage.objects` rows.

### A4 — External link: https accepted, http:// + javascript: refused · **PASS**
- Field `External URL (https)` (`placeholder="https://…"`).
- `http://example.com/x` → **refused**: `"External links must be https://"`, stays on `/admin/store/products` (no error page).
- `javascript:alert(1)` → **refused**: same message.
- `https://example.com/x` → **accepted**: toast `"Draft saved (not visible to shoppers yet)"`.
- No console errors (`a4-validate.log`, `a4-http.png`, `a4-js.png`, `a4-https.png`).
- **P2 defect:** the refusal surfaces a **raw Zod error object string** (`[{"code":"custom","message":"…","path":["external_url"]}]`) instead of a friendly message (see DEFECTS).

### A5 — Refused save (duplicate SKU) · **PARTIAL**
- MCP-level: creating a product with an existing variant SKU was refused — `warnings:["Variants could not be saved: That SKU is already used by another variant"]`, no crash.
- **P2 defect (non-atomic save):** the product row **was still created** (`qa-dup-sku-probe`, `status=draft`) with **0 variant rows** — a partial save. The admin gets a warning but a half-created product persists.
- UI toast for this path not captured; the equivalent refusal toast format is the raw Zod string (A4 finding).
- Evidence: create response; SQL `count(variant_rows)=0`.

### A6 — MCP connector · **PARTIAL (7 PASS / 2 FAIL)**

| Tool | Verdict | Evidence |
|---|---|---|
| `store_create_product_from_json` | **PASS** | dry_run → `would_create` forced `is_active:false,status:draft,catalog_visible:false`; real call created draft |
| `store_update_product_draft` | **PASS** | title+description updated, stayed draft |
| `store_set_variants` | **PASS** | replaced set S/M/L then S/M; SKUs persisted |
| `store_publish_product_with_confirmation` | **PASS** | preview refused `missing_image` on empty draft; 15-min token; publish only on 2nd call |
| `store_update_live_product` | **PASS** | live edit OK; **refused** catalog-truth break: `catalog_truth_failed … "Set a verified selling price greater than zero…"`; `dry_run` wrote nothing (price 7900 + `updated_at` unchanged) |
| `store_set_product_active` | **PASS** | preview (archive→`status:archived`) then `confirm:true` applied; used for all cleanup |
| non-admin token refused | **PASS (code)** | every store tool calls `requireStaff(ctx, STORE_ROLES)` → `forbidden` / `unauthenticated` (`src/lib/mcp/tools/_staff.ts`) |
| `attach_product_media_with_confirmation` | **FAIL** | preview OK, `confirm:true` → `media_processing_failed` for **both** an existing ILWIR `store-assets` webp **and** a public `picsum.photos/1600/2000.jpg` |
| `store_import_marketplace_product` | **FAIL** | detection+normalize OK, but **every** source failed: Shopee + Shopify + generic all → `"The source resolved to a private address and was blocked."` (SSRF false-positive) |

- Result of A6 create appears on the live store: yes — `qa-training-tee-a1` rendered on `/product/…` and on `/store` (`a8-view-store.png`).

### A7 — Admin tabs · **PASS (load) / numbers need reconciliation**
- All 6 tabs loaded with content, **zero console errors, zero 4xx/5xx**: `products` (4812 ch), `collections` (1944), `offers` (3797), `orders` (25667), `store/analytics?days=30&mode=live` (2315), `users?tab=directory` (5771, 101 players, Free/Membership column).
- Analytics cards vs SQL: console showed `LIVE PRODUCTS 17`, `… 4 of 17 live to shoppers`, `12 products in your catalogue`, `LOW-STOCK VARIANTS 1`.
  SQL: total 19, archived 9, not-archived 10, not-archived published 8, `is_active=true AND status='published'` **5**, low-stock variants **1**.
  → `LOW-STOCK VARIANTS 1` matches; the product counts (17/12/4) do **not** match any single SQL predicate → flagged for reconciliation (may be time-of-run / feed-scope differences).
- Evidence: `a7-*.png`, `a7-tabs.log`.

### A8 — Preview / "See as customer" · **PARTIAL**
- `View store` link → `/store` → **HTTP 200**, renders Official Store incl. the live `[QA]` product (`a8-view-store.png`). **PASS**.
- `/admin/store/preview/product/qa-training-tee-a1` → **body renders empty** in a cold context (`a8-admin-preview-product.png`, `a8` log: `admin preview body head:` blank). **FAIL**.
- Hard `page.goto` to `/admin/store` and `/admin/store/products` in a fresh context hangs on **"LOADING ADMIN"** (AuthBootGate) — in-app nav from `/admin` works (`explore4-store-inapp.png`). **FAIL** (see DEFECTS).

---

## FAILED

1. **A6 · `store_import_marketplace_product` — all sources blocked (SSRF false positive).** Shopee, Shopify and generic pages all fail with *"The source resolved to a private address and was blocked."* → one-link import is non-functional in production.
2. **A6 · `attach_product_media_with_confirmation` — `media_processing_failed`.** Fails on a known-good ILWIR `store-assets` webp *and* a public 1600×2000 jpg. Preview succeeds; confirm never does.
3. **A8 · Admin product preview route renders empty** (`/admin/store/preview/product/<slug>`).
4. **A8 · Hard-reload of `/admin/store*` hangs on "Loading admin"** (AuthBootGate never resolves on cold load; in-app nav is fine).

## BLOCKED

1. **Skill `ilwir-product-media-standard` — not found.** Not in the global registry, not in workspace `.claude/skills/`; only referenced by the deployed MCP tool description as `docs/store/product-media-standard.md`, which is **absent from the workspace**. Could not load → could not validate media against the standard beyond the tool's own gate.
2. **Skill `ilwir-product-importer` — not in the registry.** Found and read at `.claude/skills/ilwir-product-importer/SKILL.md` (workspace-local only).
3. **A6 "non-admin token refused"** — could not be exercised end-to-end (the connector is bound to an admin session; no non-admin MCP token available). Verified at code level only.
4. **A5 UI duplicate-SKU toast** — variant SKU editor path not driven in the remaining time; MCP-level refusal captured instead.

## NOT DONE

- A5 UI toast capture; A7 analytics number reconciliation to a single SQL predicate; A4/A5 keyboard-only + a11y pass.
- Orders **slip/refund** sub-flows inside A7 (order list + detail loaded; slip/refund not opened).
- `store_import_marketplace_product` per-marketplace matrix (all marketplaces fail identically, so the matrix is degenerate).

## NEXT

1. Fix the SSRF guard false positive — public DNS (shopee.com.my, allbirds.com) must not resolve to a private address; add a regression test with real public hosts.
2. Fix `attach_product_media_with_confirmation` confirm path (fetch → transform → store); verify with both an ILWIR-stored asset and a remote public image.
3. Make `store_create_product_from_json` **atomic** on variant failure (currently persists a product with 0 variants).
4. Replace raw Zod error strings in admin toasts with friendly copy.
5. Investigate the AuthBootGate cold-load hang on `/admin/store*` and the empty admin preview route.
6. Reconcile A7 analytics card counts (17/12/4) with SQL (5 live / 10 non-archived / 8 published).

## SKILLS TABLE

| Skill | Status | Notes |
|---|---|---|
| `qa` | **LOADED** | Global registry `…/experts/gstack/1.0.0/skills/qa`. Used for the Test→Verify loop + report shape. |
| `ilwir-product-importer` | **LOADED (workspace-local)** | Not in global registry; read `.claude/skills/ilwir-product-importer/SKILL.md`. Its pipeline (scrape → 512×512 WebP → rehost → DRAFT) informed A6 expectations. |
| `ilwir-product-media-standard` | **NOT FOUND (BLOCKED)** | No skill, no doc in workspace; only referenced by the deployed MCP tool description. |

## DEFECTS (for triage)

| # | Sev | Area | Summary |
|---|---|---|---|
| D1 | **P1** | MCP import | `store_import_marketplace_product` fails for **all** public URLs — SSRF guard blocks public hosts ("resolved to a private address"). |
| D2 | **P1** | MCP media | `attach_product_media_with_confirmation` confirm always → `media_processing_failed` (2 independent good images). |
| D3 | **P1** | Admin shell | Cold `page.goto('/admin/store*')` hangs on "Loading admin" (AuthBootGate); in-app nav works. |
| D4 | **P2** | Admin preview | `/admin/store/preview/product/<slug>` renders empty body. |
| D5 | **P2** | MCP create | Non-atomic: duplicate SKU → product created with 0 variants (partial save). |
| D6 | **P2** | Admin UX | Refusal toasts leak raw Zod error objects instead of friendly copy. |
| D7 | **P2** | Data hygiene | Pre-existing `qa-training-tee` has 3 images all with `alt=null` and `position=1` (would fail `missing_alt` publish readiness). |
| D8 | **P2** | Analytics | Store console counts (17/12/4) do not reconcile with SQL (5 live / 10 non-archived). |

## CLEANUP — `[QA]` products

**Archived by L3 (verified `archived_at` set, `is_active=false`) — 5 products:**
| slug | id | archived_at |
|---|---|---|
| `qa-mcp-draft-probe` | `0cad67c4-83c7-45dd-a147-00f981efbe69` | 2026-10-06 11:07:17Z |
| `qa-training-tee-a1` | `335d98df-336f-4951-a934-8c6945053a6d` | 2026-10-06 11:19:07Z |
| `qa-dup-sku-probe` | `0f01598f-a8e3-4bfd-9d0b-6ffd8da61c7d` | 2026-10-06 11:19:06Z |
| `qa-ext-probe-1791285511527` | `7c822a0e-486a-4f65-b901-334e9d04d81e` | 2026-10-06 11:19:07Z |
| `qa-digital-test-card` | `5ec99a27-3f77-455a-9f6f-abf3d070a92a` | 2026-10-06 12:42:45Z |

**Left in place (pre-existing, not created by L3 — listed for the lead):** `qa-training-tee` (draft), `qa-ramadan-training-plan` (published, `is_active=false`), `qa-free-dua-card` (published, `is_active=false`), `qa-partner-racket` (published, external_link, `is_active=false`).
> Note: all four are `is_active=false`; their PDPs show **"Piece unavailable"** to shoppers despite `status=published`.
> `qa-free-dua-card.thumb_url` was set by the activation attempt and has been **reverted to `null`** — the fixture is back to its exact original state.

**Could NOT clean:**
- Orphan storage object `store-assets/products/img-0966aafb-17ba-49f1-8481-84644249272e.webp` — uploaded by the admin-UI probe, **referenced 0 times** in `product_images` and `products.thumb_url`, but present in `storage.objects`. **No MCP tool exists to delete storage objects** (only table-level `admin_delete`), so this is flagged, not removed. Safe to delete manually.

---

# ADDENDUM 2 — Staff void of QA flex matches · **VOID SUCCEEDED, STANDINGS NOT FIXED (P1)**

**Goal:** void two QA flex matches polluting the public standings (`2711ffb2-9ff7-47b2-bb36-d960e138d73e`, `00b6c6e6-de8a-461d-8b04-bbe7171a9178`, both `status=confirmed`).

**Route:** `/flexmatch/<season_id>/<match_id>` — `flex_matches` has **no `league_id`**; the route's `$leagueId` is the `season_id` (`d5fb560d-e02e-49ac-b822-d02257396f63`, division `3cf09d11-ec9f-4779-a773-fd213800a210`).

## Why L5 saw 0 "Void match" occurrences
`StaffFlexMatchChip` renders inside `<StaffOnly>`, which requires **all three**:
1. `isStaff` — role `admin`/`moderator`/`super_admin`/`store_manager`/`tournament_manager` (`getMyStaffStatus`)
2. `killSwitchEnabled` — `feature_flags.staff_lens_enabled` (verified **true**)
3. `localStorage["ilwir.staff_lens"] === "1"` — the per-browser opt-in set by the TopBar **"Lens OFF/ON"** toggle

QA-Admin has `role=admin` and the kill-switch is on, yet the chip **still did not render** until the opt-in was forced. So *"sign in as admin" is not sufficient* — Staff Lens must be toggled on. (L5's QA-Flex-A likely fails both #1 and #3.)

## Result (void performed through the staff chip; no hand-written SQL)

| Check | Before | After | Verdict |
|---|---|---|---|
| `flex_matches.status` (×2) | confirmed | **void** | ✅ |
| `flex_rating_history` rows (×2 matches) | 2 + 2 | **0** | ✅ cleared |
| `flex_standings` (division 3cf09d11…) | 0f6d0391 2-0 10pts; 37d05402 0-2 2pts | **identical** | ❌ not recomputed |
| `flex_players.rating` | adf18fb5 **1720.16**; 3d6d0ff2 **1279.84** | **identical** | ❌ not reversed |

**The public leaderboard is still polluted** (#1 qa-member 2-0 1720.16; #3 e2eaccept2026 0-2 1279.84).

## Root cause (P1)

`voidFlexMatch` (`src/lib/staff-surfaces.functions.ts:159+`) calls:

```ts
await (supabaseAdmin.rpc as any)("recompute_flex_standings", { _league_id: (before as any).league_id });
```

wrapped in `try { … } catch { /* recompute RPC optional */ }` — so the failure is **silent**.

1. **The RPC does not exist.** `pg_proc` contains no `recompute_flex_standings`. The real functions are `recompute_league_standings(_season_id uuid)` and `league_fixture_recompute_standings()`.
2. **The column does not exist.** `flex_matches` has no `league_id` (it has `season_id` / `division_id`), so the argument is `undefined` regardless.
3. **No rating reversal.** `flex_players.rating` is applied by the `trg_flex_on_confirm_insert` / `trg_flex_on_confirm_update` triggers on confirm; there is **no void-aware reverse path**, so Glicko ratings are never rolled back.

**Suggested fix:** call `recompute_league_standings({ _season_id: before.season_id })`; reverse the Glicko update in `flex_players` (or add a void-aware trigger mirroring `trg_flex_on_confirm_update`); and **stop swallowing the error** — log/audit it so a failed recompute is visible.

**Minor:** the match page still renders the "CONFIRMED" result badge after void (stale React Query cache; the DB row is correctly `void`).

Evidence: `void2-*-before.png`, `void2-*-dialog.png`, `void2-*-after.png`, `void-flex2.log`.

## SELF-SCORE: **7.5 / 10**

Solid, SQL-verified evidence for A1/A2/A3/A4 and 7 of 9 A6 tools, plus a clean A7 tab walk and full cleanup. Deductions: A5/A6/A8 are partial, one skill could not be loaded, the A7 analytics reconciliation and A7 slip/refund sub-flows were not completed, and one A2 measurement had to be redone after a flawed reload-loop methodology (caught by a negative control, not by the first run).

---

# ADDENDUM — Revive task: activate a `[QA]` digital product for L2 (B4–B7) · **BLOCKED**

**Goal:** set `is_active=true` on `qa-free-dua-card` (free digital) and `qa-ramadan-training-plan` (RM19 digital) so lane-L2 can run B4/B5/B6/B7.

**Outcome: BLOCKED — cannot be done with the deployed tooling.** No digital product can be activated because the publish gate needs an image (existing products) or a digital asset (new products), and **every path that supplies either is broken in production**.

## Final product state (SQL-verified)

| slug | status | is_active | images | assets | billing | blocker |
|---|---|---|---|---|---|---|
| `qa-free-dua-card` | published | **false** | **0** | 1 | free | `missing_image` |
| `qa-ramadan-training-plan` | published | **false** | **0** | 1 | one_time | `missing_image` |
| `qa-digital-test-card` (new, L3) | draft | false | 1 | **0** | free | `missing_asset` |

## Nine paths attempted (all refused/failed)

| # | Path | Result |
|---|---|---|
| 1 | `store_publish_product_with_confirmation` (existing 2) | `publishable:false, reasons:["missing_image"]` |
| 2 | `store_publish_product_with_confirmation` (new card) | `reasons:["missing_asset","missing_price"]` → after `billing_model='free'` → `["missing_asset"]` |
| 3 | `attach_product_media_with_confirmation` (confirm) | `media_processing_failed` (Supabase-hosted webp **and** public picsum) |
| 4 | `store_attach_digital_asset` | `[url_blocked] SSRF … DNS resolution failed for www.w3.org / www.orimi.com` |
| 5 | `store_update_product_draft` patch `{images:[…]}` | `Could not find the 'images' column of 'products'` |
| 6 | `store_update_product_draft` patch `{thumb_url}` | **accepted** (`has_thumb=true`) but gate still returns `missing_image` → gate reads `product_images`, not `thumb_url` |
| 7 | `admin_insert` → `product_images` | `[store_catalog_guard_required] Direct generic writes are disabled for Store catalog…` (guard working as designed) |
| 8 | `draft_edit_product_fields` `{is_active:true}` | dry_run `would_patch` OK; real call returned a `draft_id` **snapshot only** — DB `is_active` stayed `false` |
| 9 | **Admin UI image upload** (`StoreImageDrop`) | **uploads succeed** (PUT 200 → `store-assets/products/img-0966aafb-….webp`) but the **persist step fails**: `"Product saved, but one or more images were not persisted"` + `"Couldn't rehost … — Invalid URL: /assets/photon_rs_bg-4LzusDCM.wasm"` → **0 rows in `product_images`** |
| — | `store_set_product_active` | by contract only unpublishes/archives — **never publishes** |

## ROOT CAUSE (new, higher-value than the blocker)

Two independent production faults in the media/asset pipeline:

1. **Image transform (Photon wasm) is broken client-side.** The rehost/crop step throws `Invalid URL: /assets/photon_rs_bg-4LzusDCM.wasm` — a **relative** URL passed where an absolute one is required. The file itself is served fine (`GET /assets/photon_rs_bg-4LzusDCM.wasm` → **HTTP 200**; negative control `/` → 200), so the asset ships but is **resolved incorrectly at runtime**. This is the **root cause of D2** (`attach_product_media_with_confirmation` → `media_processing_failed`) and of the UI upload persist failure.
2. **Server-side outbound fetch has no working DNS/egress.** `store_attach_digital_asset` and `store_import_marketplace_product` both fail with DNS/private-address errors for known-public hosts. This is the **root cause of D1**.

Because (1) blocks images and (2) blocks assets, **no product that requires either can ever be made publishable** — which is exactly why all three `[QA]` digital products are stuck at `is_active=false`.

## Unblock path (for whoever fixes it)

1. Fix the Photon wasm URL resolution (make it absolute against the app origin) → restores image attach + UI upload persist.
2. Fix server-side DNS/egress for the SSRF guard's public-host allow path → restores `store_attach_digital_asset` and marketplace import.
3. Then a single call activates each product:
   `store_publish_product_with_confirmation` (preview → `confirm_token` → confirm) on `069f5164-2004-473a-b83d-e68a8000c265` and `4f69603a-5a89-485d-844c-d0bf179356d2`.
4. Or, if only a demo is needed and the gate can be relaxed, an admin with DB access can set `is_active=true` directly — **not done here** (catalog writes are correctly guarded and I will not bypass them).

## Housekeeping from this attempt

- **Orphan:** `store-assets/products/img-0966aafb-17ba-49f1-8481-84644249272e.webp` (uploaded, never referenced by any product) — safe to delete.
- `qa-free-dua-card.thumb_url` was set to an existing `store-assets` webp by this attempt (no product photos added; no name/price change).
- `qa-digital-test-card` (`5ec99a27-3f77-455a-9f6f-abf3d070a92a`) left as an **inactive draft** — harmless, not visible to shoppers. Ready to finish the moment the media pipeline works.
- **Nothing was archived** (per the lead's instruction to wait for L2).
- No real product was touched; no secrets recorded; catalog writes were never bypassed.
