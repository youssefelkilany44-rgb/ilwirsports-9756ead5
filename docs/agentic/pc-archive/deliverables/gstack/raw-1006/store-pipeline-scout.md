# store-pipeline-scout: Phase D v2 store pipeline root causes (phase-c-0929 @ 57b536b9c)

Paths are relative to D:/app/ilwirsports2/_codex_work/phase-c-0929/. Research only; no repo files modified.

FIX ORDER: D-016 must land before D-017. brandImageAssetForStore also calls the broken SSRF guard (fetchImageBytes -> assertSafeUrl, brand-image.server.ts:50).

---

## D-016: every public URL "resolved to a private address" (also breaks store_attach_digital_asset and D-017)

ROOT CAUSE: src/lib/ssrf-guard.server.ts:135-138

    const dynamicImport = new Function("m", "return import(m)");
    const dnsMod = await dynamicImport("node:dns");
    addrs = await dns.lookup(host, { all: true, verbatim: true });

- Cloudflare Workers forbid code generation from strings, so new Function throws EvalError.
- The prod build keeps it verbatim (.output/server/_ssr/ssrf-guard.server-BltO-N0K.mjs:87). node:dns lookup is not a usable resolver on Workers anyway.
- The catch at :141 converts ANY failure into SsrfBlockedError("DNS resolution failed for <host>"). This is the exact message L3 saw on store_attach_digital_asset.
- src/lib/product-import.functions.ts:281-291 then labels any SsrfBlockedError as "The source resolved to a private address and was blocked".
- All adapters go through fetchWithTimeout -> assertSafeUrl (:129): apify (api.apify.com), public_reader (r.jina.ai) and direct_html. So every source fails.
- Callers affected:
  - product-import.functions.ts:129/363/618
  - admin.functions.ts:1762 (validateProductImage)
  - mcp/tools/store-attach-digital-asset.ts:33
  - brand-image.server.ts:50

MINIMAL FIX: replace ssrf-guard.server.ts:130-143 with DNS-over-HTTPS. Keep isBlockedIp and stay fail-closed.

    async function resolveDoh(host: string): Promise<string[]> {
      const out: string[] = [];
      for (const type of ["A", "AAAA"] as const) {
        const url = "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=" + type;
        const r = await fetch(url, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(3000) });
        if (!r.ok) throw new Error("DoH " + r.status);
        const j = (await r.json()) as { Status: number; Answer?: { type: number; data: string }[] };
        for (const a of j.Answer ?? []) if (a.type === 1 || a.type === 28) out.push(a.data); // skip CNAME (5)
      }
      return out;
    }
    // in assertSafeUrl, replacing the node:dns block:
    let addrs: string[];
    try { addrs = await resolveDoh(host); }
    catch { throw new SsrfBlockedError("DNS check unavailable for " + host); }
    if (!addrs.length) throw new SsrfBlockedError("No addresses for " + host);
    for (const a of addrs) if (isBlockedIp(a)) throw new SsrfBlockedError("Host " + host + " resolves to blocked address " + a);

- Delete the new Function / node:dns code and fix the header comment.
- product-import.functions.ts:290: show the real reason (String(e.message).slice(0,240)). A DNS outage must not read as "private address".
- Redirects are already re-checked per hop in fetchWithTimeout (redirect manual, :128-145).
- GAP: these follow redirects without re-checking. Make them manual with a hop loop, or reuse fetchWithTimeout.
  - brand-image.server.ts:57 (redirect follow)
  - store-attach-digital-asset.ts:42 (default follow)
  - admin.functions.ts:1769
- Test: mock fetch for DoH. A public IP passes; 10.x, 169.254.x and ::1 are blocked; a DoH failure is blocked.

SHOPEE / ADAPTERS:
- marketplaceProvider (product-import.functions.ts:78) only matches shopee.com.my. detectSourceProvider (product-source-types.ts:92) matches any shopee.*. Line 78 only drives preview.provider and query stripping; align it to host.includes("shopee.").
- Routing in product-source-adapters.server.ts:498-508:
  - Protected marketplaces (shopee, lazada, aliexpress, amazon, tiktok): apifyActorAdapter (only when configuredActorFor(provider) env is set, :443) -> publicReaderAdapter (https://r.jina.ai/<url>, :335) -> directHtmlAdapter.
  - Generic: directHtmlAdapter (JSON-LD findProductSchema, then og:/twitter: meta fallback, :222-310) -> publicReader.
- With no Apify actor configured, Shopee depends on jina, which the DNS bug also kills today.

---

## D-017: Invalid URL: /assets/photon_rs_bg-4LzusDCM.wasm

ROOT CAUSE: src/lib/brand-image.server.ts:12-38

    import { ..., initPhoton } from "@cf-wasm/photon/others";
    import photonWasmUrl from "@cf-wasm/photon/photon.wasm?url";
    const res = await fetch(photonWasmUrl); ... await initPhoton({ module: bytes });

- Vite ?url emits a root-relative CLIENT asset path. The built server chunk contains const photonWasmUrl = "/assets/photon_rs_bg-4LzusDCM.wasm" (.output/server/_ssr/brand-image.server-BkCDuGwL.mjs:32, same hash as live).
- Worker fetch() has no base URL, so it throws Invalid URL.

AN ABSOLUTE URL WILL NOT FIX IT:
- Workers refuse to compile wasm from runtime bytes ("Wasm code generation disallowed by embedder"), so WebAssembly.instantiate(bytes) would fail next.
- The inline-bytes variant was tried in ee5f89be8 and reverted in cfdac962a the same day. That subpath is not exported anyway.
- Only a precompiled wasm module imported as ESM (CompiledWasm) works on a Worker.

WORKER-SAFE APPROACH IN THIS BUILD:
- Prod is Nitro preset cloudflare-module (.output/nitro.json), via @lovable.dev/vite-tanstack-config.
- That preset sets wasm { lazy:false, esmImport:true } (node_modules/nitro/dist/_presets.mjs:715) and export conditions workerd, worker, wasm, unwasm.
- The photon workerd entry does: import photonWasmModule from "./lib/photon_rs_bg.wasm"; initPhoton.sync({module}).
- The SSR service bundle keeps @cf-wasm/photon/* as a bare import (node_modules/.nitro/vite/services/ssr/assets/brand-image.server-*.js:4). unwasm in the Nitro bundle should then emit the .wasm as an ESM module import, which Workers allow.

MINIMAL FIX:

    import { PhotonImage, Rgba, SamplingFilter, resize, crop, padding_uniform, watermark }
      from "@cf-wasm/photon/workerd";   // self-initialises from a precompiled wasm module
    // delete: initPhoton import, the ?url import, photonReady/ensurePhoton (or make ensurePhoton a no-op)

MUST VERIFY after npm run build (not run by me). grep -rn photon_rs_bg .output/server must show:
- a relative ESM import of a .wasm file;
- NO "/assets/...wasm" string;
- NO base64 plus new WebAssembly.Module(. That would mean the lovable-fetch-bundle preset, with the same runtime refusal.

FAIL-OPEN (needed regardless):
1. brand-image.server.ts:160-172: ensurePhoton() runs BEFORE the fetch and the plain upload, so a photon failure discards an image that needs no transform.
   - Reorder: srcBytes = await fetchImageBytes(url) -> plain = await uploadJpeg(srcBytes, "imported") -> try { await ensurePhoton() } catch (e) { reportServerError(...); return { plainUrl, plainPath, brandedUrl: null, brandedPath: null, thumbUrl: null, thumbPath: null }; }
   - Thumb and branded already swallow their own errors.
   - Side bug: uploadJpeg always labels uploads image/jpeg and .jpg, even webp/png. Pass the source content-type through.
2. Admin UI src/routes/admin.store.products/-product-dialog.tsx:1683-1720. StoreImageDrop uploads (:586-592) are already in store-assets, yet each is re-run through brandFn.
   - For ILWIR-owned storage URLs (same rule as isOwnedMediaUrl), skip brandFn and call addImg with the original URL (data: product_id, url, position, alt).
   - At minimum, do this in the catch at :1717 instead of counting a failure.
3. MCP src/lib/mcp/tools/attach-product-media-with-confirmation.ts:75-77 and :159-164.
   - Wrap brandImageAssetForStore in its own try.
   - On failure, if isOwnedMediaUrl(image_url) holds (exported from store-create-product-from-json.ts:27; move it to a shared lib), use selectedUrl = image_url and continue to the dedupe and insert.
   - Otherwise return media_processing_failed with the real reason.
4. import-product-url-as-draft.ts:197-215 makes the same call, and its throw rolls back the whole draft. Apply the same per-image fail-open.
5. store_attach_digital_asset does not use photon. It is blocked only by D-016.

Not involved:
- "photon" in src/lib/venues.functions.ts is the komoot geocoder.
- src/lib/image-crop.ts is pure maths.

---

## D-018: cold hard load of /admin/store* stuck on "LOADING ADMIN"

WHAT IS SPINNING:
- Two components render the same "Loading admin" label: the /admin route pendingComponent (src/routes/admin.tsx:51) and AuthBootGate (:754).
- AuthBootGate cannot hang: authBoot.ready() has a hard 900 ms timer (src/lib/auth-boot.ts:50, 215).
- The evidence shot lane-L3/explore_admin_store_products.png shows the root footer plus the spinner, which is the route pending state.
- /admin is ssr:false (admin.tsx:50), so beforeLoad runs on the client and pending lasts until beforeLoad settles.

UNBOUNDED AWAITS in /admin beforeLoad (admin.tsx:55-89):
1. requireAdminSession calls supabase.auth.getSession() (src/lib/admin-guard.ts:17) with no timeout. That waits on the auth-js initializePromise plus the navigator lock (5 s acquire, then steal), and a hung token refresh keeps it pending.
2. getStaffRole() (admin.tsx:77) is a server fn with no client deadline. Server-side it runs getClaims and staffGuard.getRoles, also with no deadline.
3. Child routes repeat step 1: admin.store.import.tsx:23, admin.store.health.tsx:11, admin.store.boosts.tsx:34, admin.store.automation.tsx:12.

In-app navigation works because the session and role are already warm.

MINIMAL FIX:
- admin-guard.ts: use the bounded boot state.

      const { authBoot } = await import("@/lib/auth-boot");
      await authBoot.ready();
      let session = authBoot.getState().session;
      if (!session && !authBoot.getState().authConfirmed) {
        session = (await withTimeout(supabase.auth.getSession(), 4000, "admin session")).data.session;
      }
      if (!session) { /* existing redirect */ }

- admin.tsx:77: const res = await withTimeout(getStaffRole(), 8000, "admin role check");
  - On timeout, the existing catch throws to errorComponent ("Admin unavailable" plus a sign-in link) instead of spinning forever.
  - Optionally add a Retry button that calls router.invalidate().
- Add data-testid="admin-route-pending" to the pendingComponent so QA can distinguish it from auth-boot-loading.

UNPROVEN: which await actually hangs in prod. The next QA run should capture console and network on a cold goto of /admin/store. lane-L3/lib.mjs has instrument(), but explore2.mjs never logged it.

---

## D-019: /admin/store/preview/product/SLUG renders empty

Almost certainly the same cold-load stall as D-018, not a preview bug:
- The route file src/routes/admin.store.preview.product.$slug.tsx only renders ProductDetail with source=preview, mode=sandbox.
- ProductDetail has explicit loading, error and not-found branches (src/components/store/ProductDetail.tsx:714/739/762), so data problems cannot render blank.
- The evidence (lane-L3/a4-a8.mjs:50-55) is a cold goto with a 9 s wait.
- a8-admin-preview-product.png is all black, about 6 KB, the same as the other cold /admin/store shots (explore_admin_store.png, l3-admin-store-products.png). The ssr:false /admin subtree never painted.

FIX: fix D-018, then re-test via in-app navigation.

WATCH: getPreviewProduct (src/lib/store-preview.functions.ts:187) reads the pinned version snapshot first. A slug missing from the pin throws "Product not found in pinned version", which renders as an error, not blank.

---

## D-020: duplicate SKU refused but product row created with 0 variants

The failing path is MCP store_create_product_from_json, not upsertProduct:
- src/lib/mcp/tools/store-create-product-from-json.ts:145-170 calls createProductDraft, which inserts the product (src/lib/store/product-authority.server.ts:136-153).
- It then calls setVariants, which throws SKU_CONFLICT_MESSAGE (product-authority.server.ts:231).
- The tool demotes that throw to warnings.push (:169), so the half-created draft persists.

MINIMAL FIX (pre-validate, plus roll back for the race):

1. After building variants (~line 126), BEFORE the dry_run return and createProductDraft:
   - Collect skus = variants.map(v => v.sku).filter(Boolean).
   - If new Set(skus).size !== skus.length, return errorResult("Two variants share the same SKU.", "sku_conflict").
   - If skus is non-empty, query sb.from("product_variants").select("sku").in("sku", skus).limit(1).
     - On a read error, return errorResult("Could not check variant SKUs", "read_failed").
     - On a hit, return errorResult(SKU_CONFLICT_MESSAGE + ": " + clash[0].sku, "sku_conflict").
2. In the catch at :168, undo the draft instead of warning:
   - sb.from("product_images").delete().eq("product_id", productId)
   - sb.from("products").delete().eq("id", productId).eq("status", "draft")
   - return errorResult(err message, "sku_conflict")

SKU_CONFLICT_MESSAGE is exported from src/lib/store-product-editor.ts:15.

---

## D-05: forged token shows "Loading your receipt..." forever

ROOT CAUSE:
- src/lib/guest-checkout.functions.ts:195 throws new Error("Order not found") when no order matches. A forged token is an ERROR, not null.
- At HEAD, src/routes/checkout.success.tsx sets refetchInterval to 6000 for every guest view, with retry 1.
- Each 6 s refetch with data undefined resets the query to status pending and clears the error (react-query 5.101 fetchState). So the subtitle reads "Loading your receipt..." nearly all the time.

The UNCOMMITTED working-tree "Spec 017 D-05" edit (lines 113-115, 401-403, 441-450) is WRONG. It assumes the server returns null:
- receiptNotFound = guestOrder.isSuccess && !o is never true.
- The interval test q.state.data !== null is true for undefined, so polling continues.

MINIMAL client-only fix. It keeps the server throw, which src/test/guest-success-nil-token.test.ts:93 pins.
- useQuery (~line 108):
  - retry: a function returning false when the error message matches /not found|expired/i, otherwise n < 1.
  - refetchInterval: (q) => (isGuestView && q.state.data ? 6000 : false), so polling starts only once an order exists.
- GuestReceiptView (~line 403): receiptNotFound = guestOrder.isError && /not found|expired/i.test(error message).
- Keep the new eyebrow, title and subtitle branches.
- Hide "Retry loading receipt" (:467) when receiptNotFound.
